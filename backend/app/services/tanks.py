"""Smart water tank calculations, ultrasonic distance conversion, and threshold alert logic."""

from datetime import datetime, timezone
from typing import Optional
from sqlalchemy.orm import Session
from app.models import Alert, TankReading, WaterTank
from app.services.realtime import event_bus


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def classify_tank_status(tank: WaterTank, level_pct: float) -> str:
    if level_pct > 100.0:
        return "overflow"
    if level_pct >= tank.full_threshold_pct:
        return "full"
    if level_pct >= tank.approaching_full_pct:
        return "approaching_full"
    if level_pct <= tank.empty_threshold_pct:
        return "empty"
    if level_pct <= tank.low_threshold_pct:
        return "low"
    return "normal"


def compute_tank_measurement(
    tank: WaterTank,
    value: float,
    unit: str,
) -> tuple[float, float, Optional[float]]:
    """Convert raw sensor/manual tank measurement into (volume_litres, level_pct, raw_distance_cm).

    Supports:
    - '%' (percentage fill)
    - 'L' (litres)
    - 'kL' (kilolitres)
    - 'cm' / 'mm' / 'm' (ultrasonic air-gap distance from top-mounted sensor)
    """
    capacity = max(1.0, float(tank.capacity_litres))
    raw_distance_cm: Optional[float] = None
    norm_unit = unit.strip()

    if norm_unit == "%":
        level_pct = value
        volume_litres = (max(0.0, level_pct) / 100.0) * capacity
    elif norm_unit.lower() == "l":
        volume_litres = max(0.0, value)
        level_pct = (volume_litres / capacity) * 100.0
    elif norm_unit.lower() == "kl":
        volume_litres = max(0.0, value * 1000.0)
        level_pct = (volume_litres / capacity) * 100.0
    elif norm_unit.lower() in ("cm", "mm", "m"):
        if norm_unit.lower() == "mm":
            dist_cm = value / 10.0
        elif norm_unit.lower() == "m":
            dist_cm = value * 100.0
        else:
            dist_cm = value
        raw_distance_cm = round(dist_cm, 2)
        if not tank.height_cm or tank.height_cm <= 0:
            raise ValueError(
                f"Tank '{tank.name}' must have height_cm configured to convert ultrasonic distance ({norm_unit})."
            )
        water_height_cm = tank.height_cm - (dist_cm - (tank.sensor_dead_zone_cm or 0.0))
        level_pct = (water_height_cm / tank.height_cm) * 100.0
        volume_litres = max(0.0, min(capacity * 1.15, (level_pct / 100.0) * capacity))
    else:
        raise ValueError(f"Unsupported tank measurement unit '{unit}'. Use %, L, kL, cm, mm, or m.")

    level_pct = round(max(0.0, min(115.0, level_pct)), 1)
    volume_litres = round(volume_litres, 1)
    return volume_litres, level_pct, raw_distance_cm


def _create_tank_alert_if_unique(
    db: Session,
    tank: WaterTank,
    alert_type: str,
    severity: str,
    description: str,
    sensor_id: Optional[int] = None,
) -> Optional[Alert]:
    if not tank.building_id:
        # Alerts table requires building_id FK; skip alert creation only if tank is unattached
        return None
    event_key = f"tank:{tank.id}:{alert_type}"
    existing = (
        db.query(Alert)
        .filter(
            Alert.event_key == event_key,
            Alert.status.in_(["New", "Acknowledged"]),
        )
        .first()
    )
    if existing:
        return None

    alert = Alert(
        building_id=tank.building_id,
        tank_id=tank.id,
        sensor_id=sensor_id,
        event_key=event_key,
        alert_type=alert_type,
        severity=severity,
        description=description,
        status="New",
    )
    db.add(alert)
    db.flush()
    return alert


def record_tank_reading(
    db: Session,
    tank: WaterTank,
    value: float,
    unit: str,
    data_source: str = "manual",
    sensor_id: Optional[int] = None,
    recorded_by: Optional[int] = None,
    remarks: Optional[str] = None,
    recorded_at: Optional[datetime] = None,
    auto_alert: bool = True,
) -> tuple[TankReading, list[Alert]]:
    """Record a tank measurement, update live tank state, evaluate thresholds, and emit SSE."""
    volume_litres, level_pct, raw_distance_cm = compute_tank_measurement(tank, value, unit)
    ts = recorded_at or _utcnow()

    status = classify_tank_status(tank, level_pct)
    reading = TankReading(
        tank_id=tank.id,
        sensor_id=sensor_id,
        volume_litres=volume_litres,
        level_pct=level_pct,
        raw_distance_cm=raw_distance_cm,
        data_source=data_source,
        recorded_by=recorded_by,
        remarks=remarks,
        recorded_at=ts,
    )
    db.add(reading)

    tank.current_volume_litres = volume_litres
    tank.current_level_pct = level_pct
    tank.status = status
    tank.last_data_source = data_source
    tank.last_updated_at = ts
    db.flush()

    created_alerts: list[Alert] = []
    if auto_alert:
        source_tag = f" [source: {data_source}]"
        if status == "overflow":
            a = _create_tank_alert_if_unique(
                db, tank, "tank_overflow", "critical",
                f"Potential overflow detected at tank '{tank.name}' ({level_pct:.1f}%, {volume_litres:,.0f} L / {tank.capacity_litres:,.0f} L). Close inlet valve immediately.{source_tag}",
                sensor_id=sensor_id,
            )
            if a:
                created_alerts.append(a)
        elif status == "full":
            a = _create_tank_alert_if_unique(
                db, tank, "tank_full", "high",
                f"Tank '{tank.name}' is FULL at {level_pct:.1f}% ({volume_litres:,.0f} L / {tank.capacity_litres:,.0f} L). Stop pump or divert flow.{source_tag}",
                sensor_id=sensor_id,
            )
            if a:
                created_alerts.append(a)
        elif status == "approaching_full":
            a = _create_tank_alert_if_unique(
                db, tank, "tank_approaching_full", "medium",
                f"Tank '{tank.name}' is approaching full capacity ({level_pct:.1f}%, threshold {tank.approaching_full_pct:.0f}%).{source_tag}",
                sensor_id=sensor_id,
            )
            if a:
                created_alerts.append(a)
        elif status == "empty":
            a = _create_tank_alert_if_unique(
                db, tank, "tank_empty", "critical",
                f"Tank '{tank.name}' is critically EMPTY ({level_pct:.1f}%, {volume_litres:,.0f} L remaining).{source_tag}",
                sensor_id=sensor_id,
            )
            if a:
                created_alerts.append(a)
        elif status == "low":
            a = _create_tank_alert_if_unique(
                db, tank, "tank_low", "high",
                f"Tank '{tank.name}' is running LOW ({level_pct:.1f}%, threshold {tank.low_threshold_pct:.0f}%).{source_tag}",
                sensor_id=sensor_id,
            )
            if a:
                created_alerts.append(a)

    event_bus.publish(
        "tank_updated",
        {
            "tank_id": tank.id,
            "code": tank.code,
            "name": tank.name,
            "building_id": tank.building_id,
            "current_volume_litres": tank.current_volume_litres,
            "current_level_pct": tank.current_level_pct,
            "capacity_litres": tank.capacity_litres,
            "status": tank.status,
            "data_source": data_source,
            "last_updated_at": ts.isoformat(),
        },
        building_id=tank.building_id,
    )

    for a in created_alerts:
        event_bus.publish(
            "alert_created",
            {
                "id": a.id,
                "building_id": a.building_id,
                "building_name": tank.building.name if tank.building else None,
                "tank_id": tank.id,
                "tank_name": tank.name,
                "event_key": a.event_key,
                "alert_type": a.alert_type,
                "severity": a.severity,
                "description": a.description,
                "status": a.status,
                "created_at": a.created_at.isoformat() if a.created_at else _utcnow().isoformat(),
            },
            building_id=a.building_id,
        )

    return reading, created_alerts

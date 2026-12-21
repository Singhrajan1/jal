from datetime import date, timedelta
from typing import Optional
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models import Alert, ApplicationSetting, Building, WaterMeter, WaterReading


def get_alert_settings(db: Session) -> dict[str, float]:
    rows = db.query(ApplicationSetting).all()
    kv = {r.setting_key: r.setting_value for r in rows}

    def as_float(key: str, default: float) -> float:
        try:
            return float(kv.get(key, default))
        except (TypeError, ValueError):
            return default

    def as_int(key: str, default: int) -> int:
        try:
            return int(float(kv.get(key, default)))
        except (TypeError, ValueError):
            return default

    return {
        "sudden_increase_threshold_pct": as_float("sudden_increase_threshold_pct", 30.0),
        "possible_leakage_consecutive_days": as_int("possible_leakage_consecutive_days", 3),
        "missing_reading_days": as_int("missing_reading_days", 2),
        "high_usage_multiplier": as_float("high_usage_multiplier", 1.0),
    }


def is_auto_evaluate_alerts_enabled(db: Session) -> bool:
    """Return True when automatic rule-based alert evaluation is enabled in settings."""
    row = (
        db.query(ApplicationSetting)
        .filter(ApplicationSetting.setting_key == "auto_evaluate_alerts")
        .first()
    )
    if not row:
        return True
    return str(row.setting_value).strip().lower() in ("true", "1", "yes")


def _create_alert_if_unique(
    db: Session,
    building_id: int,
    meter_id: Optional[int],
    alert_type: str,
    severity: str,
    description: str,
) -> Optional[Alert]:
    """Create an alert only if there is no unresolved (New/Acknowledged) alert for the same condition."""
    q = db.query(Alert).filter(
        Alert.building_id == building_id,
        Alert.alert_type == alert_type,
        Alert.status.in_(["New", "Acknowledged"]),
    )
    if meter_id is None:
        q = q.filter(Alert.meter_id.is_(None))
    else:
        q = q.filter(Alert.meter_id == meter_id)

    if q.first():
        return None

    alert = Alert(
        building_id=building_id,
        meter_id=meter_id,
        alert_type=alert_type,
        severity=severity,
        description=description,
        status="New",
    )
    db.add(alert)
    db.flush()
    return alert


def evaluate_building_alerts(
    db: Session,
    building: Building,
    reference_date: Optional[date] = None,
    cfg: Optional[dict[str, float]] = None,
) -> list[Alert]:
    """Evaluate all deterministic, rule-based water alerts for a single building."""
    cfg = cfg or get_alert_settings(db)
    ref_date = reference_date or date.today()
    created: list[Alert] = []

    meters = db.query(WaterMeter).filter(WaterMeter.building_id == building.id).all()
    meter_ids = [m.id for m in meters]

    if meter_ids:
        daily_rows = (
            db.query(
                WaterReading.reading_date,
                func.sum(WaterReading.consumption).label("total_consumption"),
            )
            .filter(WaterReading.meter_id.in_(meter_ids))
            .group_by(WaterReading.reading_date)
            .order_by(WaterReading.reading_date.desc())
            .all()
        )
    else:
        daily_rows = []

    # Filter out initial zero-only baseline day if there are newer days with actual usage
    non_zero_or_all = [row for row in daily_rows if row.total_consumption > 0] or daily_rows

    if non_zero_or_all:
        latest_day, latest_consumption = non_zero_or_all[0]
        latest_consumption = float(latest_consumption or 0.0)
        effective_limit = building.daily_usage_limit * cfg["high_usage_multiplier"]

        # Rule 1: High water usage vs configured daily building limit
        if effective_limit > 0 and latest_consumption > effective_limit:
            over_pct = ((latest_consumption - effective_limit) / effective_limit) * 100.0
            severity = "critical" if latest_consumption >= effective_limit * 1.5 else "high"
            alert = _create_alert_if_unique(
                db,
                building_id=building.id,
                meter_id=None,
                alert_type="high_usage",
                severity=severity,
                description=(
                    f"Daily consumption of {latest_consumption:,.0f} L on {latest_day.isoformat()} "
                    f"exceeded the configured daily limit of {effective_limit:,.0f} L (+{over_pct:.1f}%)."
                ),
            )
            if alert:
                created.append(alert)

        # Rule 2: Sudden consumption increase vs prior 7 comparable recorded days
        prior_days = [float(r.total_consumption or 0.0) for r in non_zero_or_all[1:8] if (r.total_consumption or 0) > 0]
        if len(prior_days) >= 2:
            prior_avg = sum(prior_days) / len(prior_days)
            if prior_avg > 0:
                increase_pct = ((latest_consumption - prior_avg) / prior_avg) * 100.0
                if increase_pct >= cfg["sudden_increase_threshold_pct"]:
                    severity = "high" if increase_pct >= 60.0 else "medium"
                    alert = _create_alert_if_unique(
                        db,
                        building_id=building.id,
                        meter_id=None,
                        alert_type="sudden_increase",
                        severity=severity,
                        description=(
                            f"Sudden consumption increase on {latest_day.isoformat()}: "
                            f"{latest_consumption:,.0f} L vs. prior {len(prior_days)}-day average of "
                            f"{prior_avg:,.0f} L (+{increase_pct:.1f}%)."
                        ),
                    )
                    if alert:
                        created.append(alert)

        # Rule 3: Possible leakage (pattern-based consecutive high-consumption days)
        consec_needed = max(2, int(cfg["possible_leakage_consecutive_days"]))
        if len(non_zero_or_all) >= consec_needed and effective_limit > 0:
            recent_n = non_zero_or_all[:consec_needed]
            # Verify dates are consecutive (or at most 1 day apart per entry) and all exceed daily limit
            dates_consecutive = all(
                (recent_n[i][0] - recent_n[i + 1][0]).days <= 1 for i in range(len(recent_n) - 1)
            )
            all_above_limit = all(float(row[1] or 0.0) > effective_limit for row in recent_n)
            if dates_consecutive and all_above_limit:
                avg_high = sum(float(r[1] or 0.0) for r in recent_n) / consec_needed
                alert = _create_alert_if_unique(
                    db,
                    building_id=building.id,
                    meter_id=None,
                    alert_type="possible_leakage",
                    severity="critical",
                    description=(
                        f"Possible leakage indicator (pattern-based estimate, not a confirmed physical leak): "
                        f"Consumption averaged {avg_high:,.0f} L/day and exceeded the {effective_limit:,.0f} L "
                        f"daily limit for {consec_needed} consecutive days ending {recent_n[0][0].isoformat()}. "
                        f"Inspect plumbing lines, valves, and overhead tanks."
                    ),
                )
                if alert:
                    created.append(alert)

    # Rule 4: Missing readings per active meter
    missing_days_threshold = max(1, int(cfg["missing_reading_days"]))
    for meter in meters:
        if meter.status != "Active":
            continue
        latest_meter_reading = (
            db.query(WaterReading.reading_date)
            .filter(WaterReading.meter_id == meter.id)
            .order_by(WaterReading.reading_date.desc())
            .first()
        )
        if latest_meter_reading:
            last_dt = latest_meter_reading[0]
            gap_days = (ref_date - last_dt).days
            last_info = f"last reading on {last_dt.isoformat()}"
        else:
            gap_days = (ref_date - meter.installation_date).days
            last_info = f"installed on {meter.installation_date.isoformat()} with no readings yet"

        if gap_days >= missing_days_threshold:
            severity = "medium" if gap_days >= missing_days_threshold * 2 else "low"
            alert = _create_alert_if_unique(
                db,
                building_id=building.id,
                meter_id=meter.id,
                alert_type="missing_readings",
                severity=severity,
                description=(
                    f"Missing reading reminder: Meter {meter.meter_name} ({meter.meter_number}) "
                    f"has had no reading for {gap_days} days ({last_info})."
                ),
            )
            if alert:
                created.append(alert)

    return created


def evaluate_all_alerts(db: Session, reference_date: Optional[date] = None) -> list[Alert]:
    cfg = get_alert_settings(db)
    buildings = db.query(Building).all()
    all_created: list[Alert] = []
    for building in buildings:
        all_created.extend(evaluate_building_alerts(db, building, reference_date=reference_date, cfg=cfg))
    db.commit()
    return all_created

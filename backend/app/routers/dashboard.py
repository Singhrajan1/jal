from datetime import date, datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.config import settings
from app.database import get_db
from app.dependencies import get_authorized_building_ids, get_current_user, require_admin
from app.models import (
    Alert,
    Building,
    IoTDevice,
    IoTSensor,
    Pipeline,
    User,
    WaterMeter,
    WaterReading,
    WaterTank,
)
from app.services.conservation import compute_building_conservation
from app.services.demo_data import clear_demo_data, detect_demo_data

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/summary")
def dashboard_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    b_query = db.query(Building)
    m_query = db.query(WaterMeter)
    a_query = db.query(Alert)

    if auth_ids is not None:
        if not auth_ids:
            return {
                "today_consumption": 0.0,
                "latest_reading_date": None,
                "monthly_consumption": 0.0,
                "total_buildings": 0,
                "total_meters": 0,
                "active_alerts": 0,
                "conservation_score": None,
                "conservation_category": "Insufficient Data",
                "recent_readings": [],
                "recent_alerts": [],
                "conservation_summary": [],
            }
        b_query = b_query.filter(Building.id.in_(auth_ids))
        m_query = m_query.filter(WaterMeter.building_id.in_(auth_ids))
        a_query = a_query.filter(Alert.building_id.in_(auth_ids))

    buildings = b_query.all()
    meters = m_query.all()
    meter_ids = [m.id for m in meters]

    today_dt = date.today()
    month_start = today_dt.replace(day=1)

    today_consumption = 0.0
    monthly_consumption = 0.0
    latest_date = None

    if meter_ids:
        today_consumption = float(
            db.query(func.coalesce(func.sum(WaterReading.consumption), 0.0))
            .filter(WaterReading.meter_id.in_(meter_ids), WaterReading.reading_date == today_dt)
            .scalar()
            or 0.0
        )
        latest_row = (
            db.query(func.max(WaterReading.reading_date))
            .filter(WaterReading.meter_id.in_(meter_ids))
            .scalar()
        )
        latest_date = latest_row

        monthly_consumption = float(
            db.query(func.coalesce(func.sum(WaterReading.consumption), 0.0))
            .filter(WaterReading.meter_id.in_(meter_ids), WaterReading.reading_date >= month_start)
            .scalar()
            or 0.0
        )

    active_alerts = (
        a_query.filter(Alert.status.in_(["New", "Acknowledged"])).count()
    )

    # Recent readings
    recent_readings = []
    if meter_ids:
        rows = (
            db.query(WaterReading, WaterMeter, Building)
            .join(WaterMeter, WaterReading.meter_id == WaterMeter.id)
            .join(Building, WaterMeter.building_id == Building.id)
            .filter(WaterReading.meter_id.in_(meter_ids))
            .order_by(WaterReading.reading_date.desc(), WaterReading.id.desc())
            .limit(8)
            .all()
        )
        recent_readings = [
            {
                "id": r.id,
                "building_id": b.id,
                "building_name": b.name,
                "meter_id": m.id,
                "meter_number": m.meter_number,
                "meter_name": m.meter_name,
                "meter_unit": m.unit,
                "reading_value": r.reading_value,
                "consumption": r.consumption,
                "reading_date": r.reading_date,
            }
            for r, m, b in rows
        ]

    # Recent alerts
    recent_alerts_rows = (
        a_query.order_by(Alert.created_at.desc(), Alert.id.desc()).limit(6).all()
    )
    recent_alerts = [
        {
            "id": a.id,
            "building_id": a.building_id,
            "building_name": a.building.name if a.building else None,
            "alert_type": a.alert_type,
            "severity": a.severity,
            "description": a.description,
            "status": a.status,
            "created_at": a.created_at,
        }
        for a in recent_alerts_rows
    ]

    # Conservation scores per building
    conservation_summary = []
    scored_values = []
    for b in buildings:
        res = compute_building_conservation(db, b, reference_date=today_dt, persist=False)
        conservation_summary.append({
            "building_id": b.id,
            "building_name": b.name,
            "score": res["score"],
            "category": res["category"],
            "has_sufficient_data": res["score_breakdown"].get("has_sufficient_data", False),
        })
        if res["score_breakdown"].get("has_sufficient_data"):
            scored_values.append(res["score"])

    avg_score = round(sum(scored_values) / len(scored_values), 1) if scored_values else None
    if avg_score is None:
        overall_cat = "Insufficient Data"
    elif avg_score >= 85:
        overall_cat = "Water Champion"
    elif avg_score >= 70:
        overall_cat = "Good Conservation"
    elif avg_score >= 50:
        overall_cat = "Needs Attention"
    else:
        overall_cat = "Critical Wastage Risk"

    demo_status = detect_demo_data(
        db,
        authorized_building_ids=auth_ids,
        include_staff_count=current_user.role == "admin",
    )

    # Extended hardware-ready dashboard metrics (additive, backward compatible)
    dev_q = db.query(IoTDevice)
    sen_q = db.query(IoTSensor)
    tank_q = db.query(WaterTank)
    if auth_ids is not None:
        dev_q = dev_q.filter(IoTDevice.building_id.in_(auth_ids))
        sen_q = sen_q.filter(IoTSensor.building_id.in_(auth_ids))
        tank_q = tank_q.filter(WaterTank.building_id.in_(auth_ids))

    devices = dev_q.all()
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    disconnected_devices = 0
    for d in devices:
        if not d.is_active:
            continue
        timeout_sec = max(60.0, d.heartbeat_interval_sec * settings.DEVICE_OFFLINE_MULTIPLIER)
        if not d.last_seen_at or (now_utc - d.last_seen_at).total_seconds() > timeout_sec:
            disconnected_devices += 1

    active_sensors = sen_q.filter(IoTSensor.is_active.is_(True)).count()
    tanks = tank_q.order_by(WaterTank.name.asc()).all()
    tank_summary = [
        {
            "id": t.id,
            "code": t.code,
            "name": t.name,
            "building_id": t.building_id,
            "current_volume_litres": t.current_volume_litres,
            "capacity_litres": t.capacity_litres,
            "current_level_pct": t.current_level_pct,
            "status": t.status,
            "last_data_source": t.last_data_source,
            "last_updated_at": t.last_updated_at,
        }
        for t in tanks
    ]
    pipelines = db.query(Pipeline).all()
    possible_water_losses = sum(1 for p in pipelines if p.status == "loss_detected")
    warning_pipelines = sum(1 for p in pipelines if p.status == "warning")

    return {
        "today_consumption": round(today_consumption, 2),
        "latest_reading_date": latest_date,
        "monthly_consumption": round(monthly_consumption, 2),
        "total_buildings": len(buildings),
        "total_meters": len(meters),
        "active_alerts": active_alerts,
        "conservation_score": avg_score,
        "conservation_category": overall_cat,
        "has_demo_data": demo_status["has_demo_data"],
        "recent_readings": recent_readings,
        "recent_alerts": recent_alerts,
        "conservation_summary": conservation_summary,
        "total_devices": len(devices),
        "active_sensors": active_sensors,
        "disconnected_devices": disconnected_devices,
        "total_tanks": len(tanks),
        "tank_summary": tank_summary,
        "total_pipelines": len(pipelines),
        "possible_water_losses": possible_water_losses,
        "warning_pipelines": warning_pipelines,
    }


@router.get("/data-status")
def dashboard_data_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return counts of demo/sample records vs real user-provided records."""
    auth_ids = get_authorized_building_ids(db, current_user)
    return detect_demo_data(
        db,
        authorized_building_ids=auth_ids,
        include_staff_count=current_user.role == "admin",
    )


@router.delete("/demo-data")
def remove_demo_data(
    confirm: bool = Query(False, description="Must be true to confirm removing sample/demo records"),
    remove_demo_staff: bool = Query(False, description="Also remove unused seeded demo staff accounts"),
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    """Admin-only safe cleanup of [DEMO]-tagged sample data. Real user records are preserved."""
    if not confirm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Confirmation required: pass confirm=true to remove sample/demo data.",
        )
    removed = clear_demo_data(
        db,
        current_admin_id=admin_user.id,
        remove_demo_staff=remove_demo_staff,
    )
    remaining = detect_demo_data(db, authorized_building_ids=None, include_staff_count=True)
    return {
        "message": "Sample/demo records removed safely. Real user records were preserved.",
        "removed": removed,
        "status": remaining,
    }


@router.get("/consumption-trends")
def dashboard_consumption_trends(
    days: int = 30,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    m_query = db.query(WaterMeter.id)
    if auth_ids is not None:
        if not auth_ids:
            return {"daily": [], "monthly": []}
        m_query = m_query.filter(WaterMeter.building_id.in_(auth_ids))
    meter_ids = [row[0] for row in m_query.all()]
    if not meter_ids:
        return {"daily": [], "monthly": []}

    end_dt = date.today()
    start_dt = end_dt - timedelta(days=max(1, days - 1))

    daily_rows = (
        db.query(
            WaterReading.reading_date,
            func.sum(WaterReading.consumption).label("total"),
        )
        .filter(
            WaterReading.meter_id.in_(meter_ids),
            WaterReading.reading_date >= start_dt,
            WaterReading.reading_date <= end_dt,
        )
        .group_by(WaterReading.reading_date)
        .order_by(WaterReading.reading_date.asc())
        .all()
    )
    daily_series = [
        {"date": r.reading_date.isoformat(), "consumption": round(float(r.total or 0.0), 2)}
        for r in daily_rows
    ]

    # Monthly aggregation across available readings (up to 12 months)
    month_start = end_dt - timedelta(days=364)
    all_recent = (
        db.query(WaterReading.reading_date, WaterReading.consumption)
        .filter(WaterReading.meter_id.in_(meter_ids), WaterReading.reading_date >= month_start)
        .all()
    )
    monthly_map: dict[str, float] = {}
    for rd, cons in all_recent:
        ym = rd.strftime("%Y-%m")
        monthly_map[ym] = monthly_map.get(ym, 0.0) + float(cons or 0.0)
    monthly_series = [{"month": k, "consumption": round(v, 2)} for k, v in sorted(monthly_map.items())]

    return {"daily": daily_series, "monthly": monthly_series}


@router.get("/building-comparison")
def dashboard_building_comparison(
    days: int = 30,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    b_query = db.query(Building)
    if auth_ids is not None:
        if not auth_ids:
            return []
        b_query = b_query.filter(Building.id.in_(auth_ids))

    buildings = b_query.order_by(Building.name.asc()).all()
    end_dt = date.today()
    start_dt = end_dt - timedelta(days=max(1, days - 1))
    result = []

    for b in buildings:
        meter_ids = [m.id for m in b.meters]
        period_total = 0.0
        today_total = 0.0
        if meter_ids:
            period_total = float(
                db.query(func.coalesce(func.sum(WaterReading.consumption), 0.0))
                .filter(
                    WaterReading.meter_id.in_(meter_ids),
                    WaterReading.reading_date >= start_dt,
                    WaterReading.reading_date <= end_dt,
                )
                .scalar()
                or 0.0
            )
            today_total = float(
                db.query(func.coalesce(func.sum(WaterReading.consumption), 0.0))
                .filter(WaterReading.meter_id.in_(meter_ids), WaterReading.reading_date == end_dt)
                .scalar()
                or 0.0
            )
        active_alerts = (
            db.query(func.count(Alert.id))
            .filter(Alert.building_id == b.id, Alert.status.in_(["New", "Acknowledged"]))
            .scalar()
            or 0
        )
        result.append({
            "building_id": b.id,
            "building_name": b.name,
            "building_type": b.building_type,
            "period_consumption": round(period_total, 2),
            "today_consumption": round(today_total, 2),
            "daily_limit": b.daily_usage_limit,
            "active_alerts": active_alerts,
        })
    return result

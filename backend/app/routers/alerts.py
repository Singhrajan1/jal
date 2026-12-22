from datetime import date, datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import assert_building_access, get_authorized_building_ids, get_current_user
from app.models import Alert, Building, Pipeline, User, WaterTank
from app.schemas import AlertActionRequest, AlertOut
from app.services.alerts import evaluate_all_alerts, evaluate_building_alerts
from app.services.realtime import event_bus

router = APIRouter(prefix="/api/alerts", tags=["Alerts"])


def _alert_to_out(a: Alert, db: Optional[Session] = None) -> AlertOut:
    tank_name = None
    pipeline_name = None
    if db is not None:
        if a.tank_id:
            t = db.query(WaterTank.name).filter(WaterTank.id == a.tank_id).first()
            tank_name = t[0] if t else None
        if a.pipeline_id:
            p = db.query(Pipeline.name).filter(Pipeline.id == a.pipeline_id).first()
            pipeline_name = p[0] if p else None
    return AlertOut(
        id=a.id,
        building_id=a.building_id,
        building_name=a.building.name if a.building else None,
        meter_id=a.meter_id,
        meter_name=a.meter.meter_name if a.meter else None,
        meter_number=a.meter.meter_number if a.meter else None,
        device_id=a.device_id,
        sensor_id=a.sensor_id,
        tank_id=a.tank_id,
        tank_name=tank_name,
        pipeline_id=a.pipeline_id,
        pipeline_name=pipeline_name,
        event_key=a.event_key or f"alert:{a.id}",
        alert_type=a.alert_type,
        severity=a.severity,
        description=a.description,
        status=a.status,
        resolution_notes=a.resolution_notes,
        created_at=a.created_at,
        resolved_at=a.resolved_at,
    )


@router.get("")
def list_alerts(
    building_id: Optional[int] = Query(None),
    tank_id: Optional[int] = Query(None),
    device_id: Optional[int] = Query(None),
    sensor_id: Optional[int] = Query(None),
    pipeline_id: Optional[int] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    severity: Optional[str] = Query(None),
    alert_type: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    q = db.query(Alert)
    if auth_ids is not None:
        if not auth_ids:
            return {"items": [], "total": 0, "page": page, "page_size": page_size}
        q = q.filter(Alert.building_id.in_(auth_ids))
    if building_id is not None:
        if auth_ids is not None and building_id not in auth_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this building.")
        q = q.filter(Alert.building_id == building_id)
    if tank_id is not None:
        q = q.filter(Alert.tank_id == tank_id)
    if device_id is not None:
        q = q.filter(Alert.device_id == device_id)
    if sensor_id is not None:
        q = q.filter(Alert.sensor_id == sensor_id)
    if pipeline_id is not None:
        q = q.filter(Alert.pipeline_id == pipeline_id)
    if start_date is not None:
        q = q.filter(Alert.created_at >= datetime.combine(start_date, datetime.min.time()))
    if end_date is not None:
        q = q.filter(Alert.created_at <= datetime.combine(end_date, datetime.max.time()))
    if status_filter:
        q = q.filter(Alert.status == status_filter)
    if severity:
        q = q.filter(Alert.severity == severity)
    if alert_type:
        q = q.filter(Alert.alert_type == alert_type)

    total = q.count()
    items = q.order_by(Alert.created_at.desc(), Alert.id.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": [_alert_to_out(a, db) for a in items],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.post("/evaluate")
def run_alert_evaluation(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == "admin":
        created = evaluate_all_alerts(db)
    else:
        auth_ids = get_authorized_building_ids(db, current_user) or []
        buildings = db.query(Building).filter(Building.id.in_(auth_ids)).all() if auth_ids else []
        created = []
        for b in buildings:
            created.extend(evaluate_building_alerts(db, b))
        db.commit()
    return {"alerts_generated": len(created)}


@router.put("/{alert_id}/acknowledge", response_model=AlertOut)
def acknowledge_alert(
    alert_id: int,
    payload: Optional[AlertActionRequest] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")
    assert_building_access(db, current_user, alert.building_id)

    if alert.status == "Resolved":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Alert is already resolved.")

    alert.status = "Acknowledged"
    if payload and payload.resolution_notes:
        alert.resolution_notes = payload.resolution_notes.strip()
    db.commit()
    db.refresh(alert)
    out = _alert_to_out(alert, db)
    event_bus.publish("alert_updated", {"id": alert.id, "status": alert.status, "event_key": out.event_key}, building_id=alert.building_id)
    return out


@router.put("/{alert_id}/resolve", response_model=AlertOut)
def resolve_alert(
    alert_id: int,
    payload: Optional[AlertActionRequest] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")
    assert_building_access(db, current_user, alert.building_id)

    if alert.status == "Resolved":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Alert is already resolved.")

    alert.status = "Resolved"
    alert.resolved_at = datetime.now(timezone.utc).replace(tzinfo=None)
    if payload and payload.resolution_notes:
        alert.resolution_notes = payload.resolution_notes.strip()
    elif not alert.resolution_notes:
        alert.resolution_notes = f"Resolved by {current_user.full_name}"
    db.commit()
    db.refresh(alert)
    out = _alert_to_out(alert, db)
    event_bus.publish("alert_updated", {"id": alert.id, "status": alert.status, "event_key": out.event_key}, building_id=alert.building_id)
    return out

from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import assert_building_access, get_authorized_building_ids, get_current_user
from app.models import Alert, Building, User
from app.schemas import AlertActionRequest, AlertOut
from app.services.alerts import evaluate_all_alerts, evaluate_building_alerts

router = APIRouter(prefix="/api/alerts", tags=["Alerts"])


def _alert_to_out(a: Alert) -> AlertOut:
    return AlertOut(
        id=a.id,
        building_id=a.building_id,
        building_name=a.building.name if a.building else None,
        meter_id=a.meter_id,
        meter_name=a.meter.meter_name if a.meter else None,
        meter_number=a.meter.meter_number if a.meter else None,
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
    if status_filter:
        q = q.filter(Alert.status == status_filter)
    if severity:
        q = q.filter(Alert.severity == severity)
    if alert_type:
        q = q.filter(Alert.alert_type == alert_type)

    total = q.count()
    items = q.order_by(Alert.created_at.desc(), Alert.id.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": [_alert_to_out(a) for a in items],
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
    return _alert_to_out(alert)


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
    return _alert_to_out(alert)

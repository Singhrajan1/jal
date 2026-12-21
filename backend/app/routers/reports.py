from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import get_authorized_building_ids, get_current_user
from app.models import Alert, User
from app.services.reports import (
    build_daily_report,
    build_monthly_report,
    build_weekly_report,
    export_report_csv,
)

router = APIRouter(prefix="/api/reports", tags=["Reports"])


def _check_building_filter(auth_ids: Optional[list[int]], building_id: Optional[int]):
    if building_id is not None and auth_ids is not None and building_id not in auth_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this building.")


@router.get("/daily")
def get_daily_report(
    building_id: Optional[int] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    _check_building_filter(auth_ids, building_id)
    report = build_daily_report(db, auth_ids, building_id, start_date, end_date)
    alert_q = db.query(Alert)
    if auth_ids is not None:
        alert_q = alert_q.filter(Alert.building_id.in_(auth_ids)) if auth_ids else alert_q.filter(False)
    if building_id is not None:
        alert_q = alert_q.filter(Alert.building_id == building_id)
    alerts = alert_q.order_by(Alert.created_at.desc()).limit(25).all()
    report["alert_history"] = [
        {
            "id": a.id,
            "building_name": a.building.name if a.building else None,
            "alert_type": a.alert_type,
            "severity": a.severity,
            "status": a.status,
            "description": a.description,
            "created_at": a.created_at,
        }
        for a in alerts
    ]
    return report


@router.get("/weekly")
def get_weekly_report(
    building_id: Optional[int] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    _check_building_filter(auth_ids, building_id)
    return build_weekly_report(db, auth_ids, building_id, start_date, end_date)


@router.get("/monthly")
def get_monthly_report(
    building_id: Optional[int] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    _check_building_filter(auth_ids, building_id)
    return build_monthly_report(db, auth_ids, building_id, start_date, end_date)


@router.get("/export")
def export_csv(
    building_id: Optional[int] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    _check_building_filter(auth_ids, building_id)
    csv_data = export_report_csv(db, auth_ids, building_id, start_date, end_date)
    filename = f"jalrakshak_water_report_{date.today().isoformat()}.csv"
    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )

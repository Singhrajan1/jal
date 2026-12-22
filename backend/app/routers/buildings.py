from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import assert_building_access, get_authorized_building_ids, get_current_user, require_admin
from app.models import Alert, Building, ConservationScore, User, WaterMeter, WaterReading
from app.schemas import BuildingCreate, BuildingOut, BuildingUpdate
from app.services.alerts import evaluate_building_alerts, is_auto_evaluate_alerts_enabled

router = APIRouter(prefix="/api/buildings", tags=["Buildings"])


def _enrich_building(db: Session, building: Building, today_dt: date) -> BuildingOut:
    meter_ids = [m.id for m in building.meters]
    total_consumption = 0.0
    today_consumption = 0.0
    if meter_ids:
        total_consumption = float(
            db.query(func.coalesce(func.sum(WaterReading.consumption), 0.0))
            .filter(WaterReading.meter_id.in_(meter_ids))
            .scalar()
            or 0.0
        )
        today_consumption = float(
            db.query(func.coalesce(func.sum(WaterReading.consumption), 0.0))
            .filter(WaterReading.meter_id.in_(meter_ids), WaterReading.reading_date == today_dt)
            .scalar()
            or 0.0
        )
    active_alerts = (
        db.query(func.count(Alert.id))
        .filter(Alert.building_id == building.id, Alert.status.in_(["New", "Acknowledged"]))
        .scalar()
        or 0
    )
    latest_score_row = (
        db.query(ConservationScore.score)
        .filter(ConservationScore.building_id == building.id)
        .order_by(ConservationScore.calculation_date.desc(), ConservationScore.id.desc())
        .first()
    )
    return BuildingOut(
        id=building.id,
        name=building.name,
        address=building.address,
        building_type=building.building_type,
        floors=building.floors,
        assigned_staff_id=building.assigned_staff_id,
        daily_usage_limit=building.daily_usage_limit,
        latitude=building.latitude,
        longitude=building.longitude,
        created_at=building.created_at,
        assigned_staff_name=building.assigned_staff.full_name if building.assigned_staff else None,
        meter_count=len(meter_ids),
        total_consumption=round(total_consumption, 2),
        today_consumption=round(today_consumption, 2),
        active_alerts=active_alerts,
        latest_score=latest_score_row[0] if latest_score_row else None,
    )


@router.get("")
def list_buildings(
    search: Optional[str] = Query(None),
    building_type: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    q = db.query(Building)
    if auth_ids is not None:
        if not auth_ids:
            return {"items": [], "total": 0, "page": page, "page_size": page_size}
        q = q.filter(Building.id.in_(auth_ids))
    if search:
        term = f"%{search.strip()}%"
        q = q.filter((Building.name.ilike(term)) | (Building.address.ilike(term)))
    if building_type:
        q = q.filter(Building.building_type == building_type)

    total = q.count()
    items = q.order_by(Building.name.asc()).offset((page - 1) * page_size).limit(page_size).all()
    today_dt = date.today()
    return {
        "items": [_enrich_building(db, b, today_dt) for b in items],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.post("", response_model=BuildingOut, status_code=status.HTTP_201_CREATED)
def create_building(
    payload: BuildingCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    if payload.assigned_staff_id is not None:
        staff = db.query(User).filter(User.id == payload.assigned_staff_id).first()
        if not staff:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Assigned staff user not found.")
        if not staff.is_active:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot assign an inactive user.")

    building = Building(
        name=payload.name.strip(),
        address=payload.address.strip(),
        building_type=payload.building_type,
        floors=payload.floors,
        assigned_staff_id=payload.assigned_staff_id,
        daily_usage_limit=payload.daily_usage_limit,
        latitude=payload.latitude,
        longitude=payload.longitude,
    )
    db.add(building)
    db.commit()
    db.refresh(building)
    return _enrich_building(db, building, date.today())


@router.get("/{building_id}")
def get_building_detail(
    building_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    building = assert_building_access(db, current_user, building_id)
    summary = _enrich_building(db, building, date.today())

    meters = [
        {
            "id": m.id,
            "meter_number": m.meter_number,
            "meter_name": m.meter_name,
            "meter_type": m.meter_type,
            "unit": m.unit,
            "status": m.status,
            "installation_date": m.installation_date,
        }
        for m in building.meters
    ]

    meter_ids = [m.id for m in building.meters]
    recent_readings = []
    if meter_ids:
        rows = (
            db.query(WaterReading, WaterMeter)
            .join(WaterMeter, WaterReading.meter_id == WaterMeter.id)
            .filter(WaterReading.meter_id.in_(meter_ids))
            .order_by(WaterReading.reading_date.desc(), WaterReading.id.desc())
            .limit(15)
            .all()
        )
        recent_readings = [
            {
                "id": r.id,
                "meter_id": m.id,
                "meter_number": m.meter_number,
                "meter_name": m.meter_name,
                "meter_unit": m.unit,
                "reading_value": r.reading_value,
                "consumption": r.consumption,
                "reading_date": r.reading_date,
                "remarks": r.remarks,
            }
            for r, m in rows
        ]

    alerts = (
        db.query(Alert)
        .filter(Alert.building_id == building.id)
        .order_by(Alert.created_at.desc())
        .limit(10)
        .all()
    )

    return {
        "building": summary,
        "meters": meters,
        "recent_readings": recent_readings,
        "alerts": [
            {
                "id": a.id,
                "alert_type": a.alert_type,
                "severity": a.severity,
                "description": a.description,
                "status": a.status,
                "created_at": a.created_at,
            }
            for a in alerts
        ],
    }


@router.put("/{building_id}", response_model=BuildingOut)
def update_building(
    building_id: int,
    payload: BuildingUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    building = db.query(Building).filter(Building.id == building_id).first()
    if not building:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Building not found.")

    old_limit = building.daily_usage_limit
    update_data = payload.model_dump(exclude_unset=True)
    if "assigned_staff_id" in update_data and update_data["assigned_staff_id"] is not None:
        staff = db.query(User).filter(User.id == update_data["assigned_staff_id"]).first()
        if not staff:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Assigned staff user not found.")
        if not staff.is_active:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot assign an inactive user.")

    for key, val in update_data.items():
        if isinstance(val, str):
            val = val.strip()
        setattr(building, key, val)

    db.flush()
    if (
        "daily_usage_limit" in update_data
        and update_data["daily_usage_limit"] != old_limit
        and is_auto_evaluate_alerts_enabled(db)
    ):
        evaluate_building_alerts(db, building, reference_date=date.today())

    db.commit()
    db.refresh(building)
    return _enrich_building(db, building, date.today())


@router.delete("/{building_id}", status_code=status.HTTP_200_OK)
def delete_building(
    building_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    building = db.query(Building).filter(Building.id == building_id).first()
    if not building:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Building not found.")
    db.delete(building)
    db.commit()
    return {"message": "Building deleted successfully."}

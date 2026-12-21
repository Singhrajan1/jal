from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import assert_building_access, get_authorized_building_ids, get_current_user, require_admin
from app.models import Building, User, WaterMeter, WaterReading
from app.schemas import MeterCreate, MeterOut, MeterUpdate
from app.services.readings import recalculate_meter_consumptions

router = APIRouter(prefix="/api/meters", tags=["Water Meters"])


def _enrich_meter(db: Session, meter: WaterMeter) -> MeterOut:
    latest = (
        db.query(WaterReading)
        .filter(WaterReading.meter_id == meter.id)
        .order_by(WaterReading.reading_date.desc(), WaterReading.id.desc())
        .first()
    )
    total_consumption = float(
        db.query(func.coalesce(func.sum(WaterReading.consumption), 0.0))
        .filter(WaterReading.meter_id == meter.id)
        .scalar()
        or 0.0
    )
    return MeterOut(
        id=meter.id,
        meter_number=meter.meter_number,
        meter_name=meter.meter_name,
        building_id=meter.building_id,
        installation_date=meter.installation_date,
        meter_type=meter.meter_type,
        unit=meter.unit,
        status=meter.status,
        created_at=meter.created_at,
        building_name=meter.building.name if meter.building else None,
        latest_reading_value=latest.reading_value if latest else None,
        latest_reading_date=latest.reading_date if latest else None,
        total_consumption=round(total_consumption, 2),
    )


@router.get("")
def list_meters(
    building_id: Optional[int] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    q = db.query(WaterMeter)
    if auth_ids is not None:
        if not auth_ids:
            return {"items": [], "total": 0, "page": page, "page_size": page_size}
        q = q.filter(WaterMeter.building_id.in_(auth_ids))
    if building_id is not None:
        if auth_ids is not None and building_id not in auth_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this building.")
        q = q.filter(WaterMeter.building_id == building_id)
    if status_filter:
        q = q.filter(WaterMeter.status == status_filter)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter((WaterMeter.meter_name.ilike(term)) | (WaterMeter.meter_number.ilike(term)))

    total = q.count()
    items = q.order_by(WaterMeter.meter_number.asc()).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": [_enrich_meter(db, m) for m in items],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.post("", response_model=MeterOut, status_code=status.HTTP_201_CREATED)
def create_meter(
    payload: MeterCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    building = db.query(Building).filter(Building.id == payload.building_id).first()
    if not building:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Building not found.")

    dup = db.query(WaterMeter).filter(WaterMeter.meter_number == payload.meter_number.strip()).first()
    if dup:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Meter number already exists.")

    meter = WaterMeter(
        meter_number=payload.meter_number.strip(),
        meter_name=payload.meter_name.strip(),
        building_id=payload.building_id,
        installation_date=payload.installation_date,
        meter_type=payload.meter_type,
        unit=payload.unit,
        status=payload.status,
    )
    db.add(meter)
    db.commit()
    db.refresh(meter)
    return _enrich_meter(db, meter)


@router.get("/{meter_id}")
def get_meter_detail(
    meter_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    meter = db.query(WaterMeter).filter(WaterMeter.id == meter_id).first()
    if not meter:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Water meter not found.")
    assert_building_access(db, current_user, meter.building_id)
    readings = (
        db.query(WaterReading)
        .filter(WaterReading.meter_id == meter.id)
        .order_by(WaterReading.reading_date.desc(), WaterReading.id.desc())
        .limit(30)
        .all()
    )
    return {
        "meter": _enrich_meter(db, meter),
        "history": [
            {
                "id": r.id,
                "reading_value": r.reading_value,
                "consumption": r.consumption,
                "reading_date": r.reading_date,
                "remarks": r.remarks,
                "is_reset": r.is_reset,
            }
            for r in readings
        ],
    }


@router.put("/{meter_id}", response_model=MeterOut)
def update_meter(
    meter_id: int,
    payload: MeterUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    meter = db.query(WaterMeter).filter(WaterMeter.id == meter_id).first()
    if not meter:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Water meter not found.")

    update_data = payload.model_dump(exclude_unset=True)
    if "building_id" in update_data:
        building = db.query(Building).filter(Building.id == update_data["building_id"]).first()
        if not building:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target building not found.")
    if "meter_number" in update_data:
        dup = (
            db.query(WaterMeter)
            .filter(WaterMeter.meter_number == update_data["meter_number"].strip(), WaterMeter.id != meter_id)
            .first()
        )
        if dup:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Meter number already exists.")

    recalc_needed = (
        ("unit" in update_data and update_data["unit"] != meter.unit)
        or ("meter_type" in update_data and update_data["meter_type"] != meter.meter_type)
    )
    for key, val in update_data.items():
        if isinstance(val, str):
            val = val.strip()
        setattr(meter, key, val)

    db.flush()
    if recalc_needed:
        recalculate_meter_consumptions(db, meter)

    db.commit()
    db.refresh(meter)
    return _enrich_meter(db, meter)


@router.delete("/{meter_id}", status_code=status.HTTP_200_OK)
def delete_meter(
    meter_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    meter = db.query(WaterMeter).filter(WaterMeter.id == meter_id).first()
    if not meter:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Water meter not found.")
    db.delete(meter)
    db.commit()
    return {"message": "Water meter deleted successfully."}

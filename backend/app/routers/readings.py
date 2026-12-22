from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import assert_building_access, get_authorized_building_ids, get_current_user, require_admin
from app.models import Building, User, WaterMeter, WaterReading
from app.schemas import ImportResult, ReadingCreate, ReadingOut, ReadingUpdate
from app.services.alerts import (
    evaluate_building_alerts,
    get_alert_settings,
    is_auto_evaluate_alerts_enabled,
)
from app.services.importer import import_readings_records
from app.services.readings import recalculate_meter_consumptions, validate_reading_sequence
from app.services.realtime import event_bus

router = APIRouter(prefix="/api/readings", tags=["Water Readings"])


def _reading_to_out(r: WaterReading) -> ReadingOut:
    meter = r.meter
    building = meter.building if meter else None
    return ReadingOut(
        id=r.id,
        meter_id=r.meter_id,
        meter_number=meter.meter_number if meter else None,
        meter_name=meter.meter_name if meter else None,
        meter_type=meter.meter_type if meter else None,
        meter_unit=meter.unit if meter else None,
        building_id=building.id if building else None,
        building_name=building.name if building else None,
        reading_value=r.reading_value,
        consumption=r.consumption,
        reading_date=r.reading_date,
        remarks=r.remarks,
        is_reset=r.is_reset,
        source=getattr(r, "source", "manual") or "manual",
        recorded_by=r.recorded_by,
        recorded_by_name=r.recorder.full_name if r.recorder else None,
        created_at=r.created_at,
    )


@router.get("")
def list_readings(
    building_id: Optional[int] = Query(None),
    meter_id: Optional[int] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    q = (
        db.query(WaterReading)
        .join(WaterMeter, WaterReading.meter_id == WaterMeter.id)
        .join(Building, WaterMeter.building_id == Building.id)
    )
    if auth_ids is not None:
        if not auth_ids:
            return {"items": [], "total": 0, "page": page, "page_size": page_size}
        q = q.filter(Building.id.in_(auth_ids))
    if building_id is not None:
        if auth_ids is not None and building_id not in auth_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this building.")
        q = q.filter(Building.id == building_id)
    if meter_id is not None:
        q = q.filter(WaterReading.meter_id == meter_id)
    if start_date is not None:
        q = q.filter(WaterReading.reading_date >= start_date)
    if end_date is not None:
        q = q.filter(WaterReading.reading_date <= end_date)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            (WaterMeter.meter_number.ilike(term))
            | (WaterMeter.meter_name.ilike(term))
            | (Building.name.ilike(term))
            | (WaterReading.remarks.ilike(term))
        )

    total = q.count()
    items = (
        q.order_by(WaterReading.reading_date.desc(), WaterReading.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [_reading_to_out(r) for r in items],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.post("", response_model=ReadingOut, status_code=status.HTTP_201_CREATED)
def create_reading(
    payload: ReadingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    meter = db.query(WaterMeter).filter(WaterMeter.id == payload.meter_id).first()
    if not meter:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Water meter not found.")
    building = assert_building_access(db, current_user, meter.building_id)

    validate_reading_sequence(
        db=db,
        meter=meter,
        reading_date=payload.reading_date,
        reading_value=payload.reading_value,
        is_reset=payload.is_reset,
        user=current_user,
    )

    reading = WaterReading(
        meter_id=meter.id,
        reading_value=payload.reading_value,
        consumption=0.0,
        reading_date=payload.reading_date,
        remarks=payload.remarks.strip() if payload.remarks else None,
        is_reset=payload.is_reset,
        source=payload.source or "manual",
        recorded_by=current_user.id,
    )
    db.add(reading)
    db.flush()
    recalculate_meter_consumptions(db, meter)

    created_alerts = []
    if is_auto_evaluate_alerts_enabled(db):
        cfg = get_alert_settings(db)
        created_alerts = evaluate_building_alerts(db, building, reference_date=payload.reading_date, cfg=cfg)

    db.commit()
    db.refresh(reading)

    out = _reading_to_out(reading)
    event_bus.publish(
        "reading_created",
        {
            "id": out.id,
            "meter_id": out.meter_id,
            "meter_name": out.meter_name,
            "building_id": out.building_id,
            "building_name": out.building_name,
            "reading_value": out.reading_value,
            "consumption": out.consumption,
            "reading_date": out.reading_date.isoformat(),
            "source": out.source,
        },
        building_id=out.building_id,
    )
    for a in created_alerts:
        event_bus.publish(
            "alert_created",
            {
                "id": a.id,
                "building_id": a.building_id,
                "building_name": building.name,
                "event_key": a.event_key or f"alert:{a.id}",
                "alert_type": a.alert_type,
                "severity": a.severity,
                "description": a.description,
                "status": a.status,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            },
            building_id=a.building_id,
        )
    return out


@router.put("/{reading_id}", response_model=ReadingOut)
def update_reading(
    reading_id: int,
    payload: ReadingUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    reading = db.query(WaterReading).filter(WaterReading.id == reading_id).first()
    if not reading:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Water reading not found.")

    meter = reading.meter
    building = assert_building_access(db, current_user, meter.building_id)

    new_date = payload.reading_date if payload.reading_date is not None else reading.reading_date
    new_value = payload.reading_value if payload.reading_value is not None else reading.reading_value
    new_reset = payload.is_reset if payload.is_reset is not None else reading.is_reset

    validate_reading_sequence(
        db=db,
        meter=meter,
        reading_date=new_date,
        reading_value=new_value,
        is_reset=new_reset,
        user=current_user,
        exclude_reading_id=reading.id,
    )

    reading.reading_date = new_date
    reading.reading_value = new_value
    reading.is_reset = new_reset
    if payload.remarks is not None:
        reading.remarks = payload.remarks.strip() or None

    db.flush()
    recalculate_meter_consumptions(db, meter)
    if is_auto_evaluate_alerts_enabled(db):
        evaluate_building_alerts(db, building, reference_date=new_date)

    db.commit()
    db.refresh(reading)
    return _reading_to_out(reading)


@router.delete("/{reading_id}", status_code=status.HTTP_200_OK)
def delete_reading(
    reading_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    reading = db.query(WaterReading).filter(WaterReading.id == reading_id).first()
    if not reading:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Water reading not found.")
    meter = reading.meter
    building = meter.building if meter else None
    db.delete(reading)
    db.flush()
    recalculate_meter_consumptions(db, meter)
    if building and is_auto_evaluate_alerts_enabled(db):
        evaluate_building_alerts(db, building, reference_date=date.today())
    db.commit()
    return {"message": "Water reading deleted and subsequent consumption recalculated."}


@router.post("/import", response_model=ImportResult)
async def import_readings(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    if not file.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No file uploaded.")
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File exceeds 5 MB limit.")
    result = import_readings_records(db, file.filename, content, current_user)
    return result


@router.get("/import/template")
def download_import_template(_: User = Depends(get_current_user)):
    csv_content = (
        "meter_number,reading_date,reading_value,remarks,is_reset\n"
        "YOUR-METER-ID,2026-12-15,12450,EXAMPLE ROW - replace with real reading,false\n"
        "YOUR-METER-ID,2026-12-16,13180,EXAMPLE ROW - replace with real reading,false\n"
    )
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=jalrakshak_readings_template.csv"},
    )

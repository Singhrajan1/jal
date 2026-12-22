"""Smart water tank monitoring API endpoints."""

from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import assert_building_access, get_authorized_building_ids, get_current_user, require_admin
from app.models import Building, TankReading, User, WaterTank
from app.services.tanks import record_tank_reading

router = APIRouter(prefix="/api/tanks", tags=["Smart Water Tanks"])


class TankCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=60)
    name: str = Field(..., min_length=2, max_length=150)
    building_id: Optional[int] = None
    location_name: Optional[str] = Field(None, max_length=200)
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    capacity_litres: float = Field(..., gt=0, le=50_000_000)
    height_cm: Optional[float] = Field(None, gt=0, le=5000)
    sensor_dead_zone_cm: float = Field(0.0, ge=0, le=200)
    full_threshold_pct: float = Field(95.0, gt=0, le=100)
    approaching_full_pct: float = Field(85.0, gt=0, le=100)
    low_threshold_pct: float = Field(20.0, ge=0, le=100)
    empty_threshold_pct: float = Field(5.0, ge=0, le=100)


class TankUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=150)
    building_id: Optional[int] = None
    location_name: Optional[str] = Field(None, max_length=200)
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    capacity_litres: Optional[float] = Field(None, gt=0, le=50_000_000)
    height_cm: Optional[float] = Field(None, gt=0, le=5000)
    sensor_dead_zone_cm: Optional[float] = Field(None, ge=0, le=200)
    full_threshold_pct: Optional[float] = Field(None, gt=0, le=100)
    approaching_full_pct: Optional[float] = Field(None, gt=0, le=100)
    low_threshold_pct: Optional[float] = Field(None, ge=0, le=100)
    empty_threshold_pct: Optional[float] = Field(None, ge=0, le=100)


class TankReadingCreate(BaseModel):
    value: float = Field(..., ge=0)
    unit: Literal["%", "L", "kL", "cm", "mm", "m"] = "%"
    data_source: Literal["manual", "sensor", "simulation"] = "manual"
    remarks: Optional[str] = Field(None, max_length=500)


def _tank_to_dict(t: WaterTank) -> dict:
    return {
        "id": t.id,
        "code": t.code,
        "name": t.name,
        "building_id": t.building_id,
        "building_name": t.building.name if t.building else None,
        "location_name": t.location_name,
        "latitude": t.latitude,
        "longitude": t.longitude,
        "capacity_litres": t.capacity_litres,
        "current_volume_litres": t.current_volume_litres,
        "current_level_pct": t.current_level_pct,
        "height_cm": t.height_cm,
        "sensor_dead_zone_cm": t.sensor_dead_zone_cm,
        "full_threshold_pct": t.full_threshold_pct,
        "approaching_full_pct": t.approaching_full_pct,
        "low_threshold_pct": t.low_threshold_pct,
        "empty_threshold_pct": t.empty_threshold_pct,
        "status": t.status,
        "last_data_source": t.last_data_source,
        "last_updated_at": t.last_updated_at,
        "created_at": t.created_at,
    }


@router.get("")
def list_tanks(
    building_id: Optional[int] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    q = db.query(WaterTank)
    if auth_ids is not None:
        if not auth_ids:
            return []
        q = q.filter(WaterTank.building_id.in_(auth_ids))
    if building_id is not None:
        if auth_ids is not None and building_id not in auth_ids:
            raise HTTPException(status_code=403, detail="Not authorized for this building.")
        q = q.filter(WaterTank.building_id == building_id)
    if status_filter:
        q = q.filter(WaterTank.status == status_filter)
    return [_tank_to_dict(t) for t in q.order_by(WaterTank.name.asc()).all()]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_tank(
    payload: TankCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    code = payload.code.strip().upper()
    if db.query(WaterTank).filter(WaterTank.code == code).first():
        raise HTTPException(status_code=400, detail=f"Tank code '{code}' already exists.")
    if payload.building_id and not db.query(Building).filter(Building.id == payload.building_id).first():
        raise HTTPException(status_code=404, detail="Building not found.")
    if payload.approaching_full_pct > payload.full_threshold_pct:
        raise HTTPException(status_code=400, detail="approaching_full_pct cannot exceed full_threshold_pct.")
    if payload.empty_threshold_pct > payload.low_threshold_pct:
        raise HTTPException(status_code=400, detail="empty_threshold_pct cannot exceed low_threshold_pct.")

    tank = WaterTank(
        code=code,
        name=payload.name.strip(),
        building_id=payload.building_id,
        location_name=payload.location_name.strip() if payload.location_name else None,
        latitude=payload.latitude,
        longitude=payload.longitude,
        capacity_litres=payload.capacity_litres,
        height_cm=payload.height_cm,
        sensor_dead_zone_cm=payload.sensor_dead_zone_cm,
        full_threshold_pct=payload.full_threshold_pct,
        approaching_full_pct=payload.approaching_full_pct,
        low_threshold_pct=payload.low_threshold_pct,
        empty_threshold_pct=payload.empty_threshold_pct,
        status="unknown",
        last_data_source="none",
    )
    db.add(tank)
    db.commit()
    db.refresh(tank)
    return _tank_to_dict(tank)


@router.put("/{tank_id}")
def update_tank(
    tank_id: int,
    payload: TankUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    tank = db.query(WaterTank).filter(WaterTank.id == tank_id).first()
    if not tank:
        raise HTTPException(status_code=404, detail="Water tank not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(tank, k, v.strip() if isinstance(v, str) else v)
    if tank.approaching_full_pct > tank.full_threshold_pct:
        raise HTTPException(status_code=400, detail="approaching_full_pct cannot exceed full_threshold_pct.")
    if tank.empty_threshold_pct > tank.low_threshold_pct:
        raise HTTPException(status_code=400, detail="empty_threshold_pct cannot exceed low_threshold_pct.")
    db.commit()
    db.refresh(tank)
    return _tank_to_dict(tank)


@router.delete("/{tank_id}")
def delete_tank(
    tank_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    tank = db.query(WaterTank).filter(WaterTank.id == tank_id).first()
    if not tank:
        raise HTTPException(status_code=404, detail="Water tank not found.")
    db.delete(tank)
    db.commit()
    return {"message": "Water tank deleted successfully."}


@router.post("/{tank_id}/readings", status_code=status.HTTP_201_CREATED)
def add_tank_reading(
    tank_id: int,
    payload: TankReadingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tank = db.query(WaterTank).filter(WaterTank.id == tank_id).first()
    if not tank:
        raise HTTPException(status_code=404, detail="Water tank not found.")
    if tank.building_id:
        assert_building_access(db, current_user, tank.building_id)
    try:
        reading, alerts = record_tank_reading(
            db=db,
            tank=tank,
            value=payload.value,
            unit=payload.unit,
            data_source=payload.data_source,
            recorded_by=current_user.id,
            remarks=payload.remarks,
            auto_alert=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    db.commit()
    db.refresh(tank)
    return {
        "tank": _tank_to_dict(tank),
        "reading": {
            "id": reading.id,
            "volume_litres": reading.volume_litres,
            "level_pct": reading.level_pct,
            "raw_distance_cm": reading.raw_distance_cm,
            "data_source": reading.data_source,
            "recorded_at": reading.recorded_at,
        },
        "alerts_generated": len(alerts),
    }


@router.get("/{tank_id}/readings")
def list_tank_readings(
    tank_id: int,
    limit: int = Query(30, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tank = db.query(WaterTank).filter(WaterTank.id == tank_id).first()
    if not tank:
        raise HTTPException(status_code=404, detail="Water tank not found.")
    if tank.building_id:
        assert_building_access(db, current_user, tank.building_id)
    rows = (
        db.query(TankReading)
        .filter(TankReading.tank_id == tank_id)
        .order_by(TankReading.recorded_at.desc(), TankReading.id.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": r.id,
            "tank_id": r.tank_id,
            "sensor_id": r.sensor_id,
            "volume_litres": r.volume_litres,
            "level_pct": r.level_pct,
            "raw_distance_cm": r.raw_distance_cm,
            "data_source": r.data_source,
            "remarks": r.remarks,
            "recorded_at": r.recorded_at,
        }
        for r in rows
    ]

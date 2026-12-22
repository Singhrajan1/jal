"""Hardware-independent IoT device, sensor type, sensor, and telemetry API endpoints."""

import json
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.auth import decode_access_token
from app.config import settings
from app.database import get_db
from app.dependencies import get_authorized_building_ids, get_current_user, require_admin
from app.iot.adapters.http_adapter import HttpTelemetryAdapter
from app.iot.pipeline import ingest_telemetry
from app.iot.schemas import TelemetryBatchPayload, TelemetryResult
from app.iot.security import (
    DEVICE_TOKEN_PREFIX,
    SlidingWindowRateLimiter,
    generate_device_token,
    verify_device_token,
)
from app.models import (
    Building,
    IoTDevice,
    IoTSensor,
    SensorTypeDefinition,
    TelemetryEvent,
    User,
    WaterMeter,
    WaterTank,
)

router = APIRouter(prefix="/api/iot", tags=["IoT Hardware & Telemetry"])
http_adapter = HttpTelemetryAdapter()
telemetry_limiter = SlidingWindowRateLimiter(max_requests=settings.IOT_RATE_LIMIT_PER_MINUTE, window_seconds=60)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


# --- Request / Response Schemas ---
class SensorTypeCreate(BaseModel):
    type_key: str = Field(..., min_length=2, max_length=60)
    display_name: str = Field(..., min_length=2, max_length=120)
    category: Literal["flow", "level", "pressure", "leak", "quality", "environmental", "custom"] = "custom"
    default_unit: str = Field(..., min_length=1, max_length=24)
    allowed_units: list[str] = Field(default_factory=list)
    value_min: Optional[float] = None
    value_max: Optional[float] = None
    description: Optional[str] = Field(None, max_length=600)


class DeviceCreate(BaseModel):
    device_uid: str = Field(..., min_length=2, max_length=80)
    name: str = Field(..., min_length=2, max_length=150)
    board_type: str = Field("ESP32", max_length=60)
    firmware_version: Optional[str] = Field(None, max_length=40)
    building_id: Optional[int] = None
    description: Optional[str] = Field(None, max_length=500)
    protocol: Literal["http", "mqtt", "both"] = "http"
    heartbeat_interval_sec: int = Field(300, ge=10, le=86400)
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    metadata: Optional[dict[str, Any]] = None


class DeviceUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=150)
    board_type: Optional[str] = Field(None, max_length=60)
    firmware_version: Optional[str] = Field(None, max_length=40)
    building_id: Optional[int] = None
    description: Optional[str] = Field(None, max_length=500)
    protocol: Optional[Literal["http", "mqtt", "both"]] = None
    is_active: Optional[bool] = None
    heartbeat_interval_sec: Optional[int] = Field(None, ge=10, le=86400)
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)


class SensorCreate(BaseModel):
    device_id: int
    sensor_uid: str = Field(..., min_length=1, max_length=80)
    name: str = Field(..., min_length=2, max_length=150)
    sensor_type: str = Field(..., min_length=2, max_length=60)
    unit: str = Field(..., min_length=1, max_length=24)
    building_id: Optional[int] = None
    meter_id: Optional[int] = None
    tank_id: Optional[int] = None
    min_threshold: Optional[float] = None
    max_threshold: Optional[float] = None
    calibration_offset: float = 0.0
    calibration_scale: float = 1.0


class SensorUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=150)
    sensor_type: Optional[str] = Field(None, min_length=2, max_length=60)
    unit: Optional[str] = Field(None, min_length=1, max_length=24)
    building_id: Optional[int] = None
    meter_id: Optional[int] = None
    tank_id: Optional[int] = None
    min_threshold: Optional[float] = None
    max_threshold: Optional[float] = None
    calibration_offset: Optional[float] = None
    calibration_scale: Optional[float] = None
    is_active: Optional[bool] = None


def _compute_effective_status(device: IoTDevice, now: datetime) -> str:
    if not device.is_active:
        return "inactive"
    if not device.last_seen_at:
        return "unknown"
    timeout_sec = max(60.0, device.heartbeat_interval_sec * settings.DEVICE_OFFLINE_MULTIPLIER)
    elapsed = (now - device.last_seen_at).total_seconds()
    if elapsed <= timeout_sec:
        return "online"
    return "offline"


def _sensor_to_dict(s: IoTSensor) -> dict[str, Any]:
    return {
        "id": s.id,
        "device_id": s.device_id,
        "device_uid": s.device.device_uid if s.device else None,
        "sensor_uid": s.sensor_uid,
        "name": s.name,
        "sensor_type": s.sensor_type,
        "unit": s.unit,
        "building_id": s.building_id,
        "building_name": s.building.name if s.building else None,
        "meter_id": s.meter_id,
        "meter_number": s.meter.meter_number if s.meter else None,
        "tank_id": s.tank_id,
        "tank_name": s.tank.name if s.tank else None,
        "min_threshold": s.min_threshold,
        "max_threshold": s.max_threshold,
        "calibration_offset": s.calibration_offset,
        "calibration_scale": s.calibration_scale,
        "is_active": s.is_active,
        "last_value": s.last_value,
        "last_reading_at": s.last_reading_at,
        "created_at": s.created_at,
    }


def _device_to_dict(d: IoTDevice, now: datetime) -> dict[str, Any]:
    eff_status = _compute_effective_status(d, now)
    return {
        "id": d.id,
        "device_uid": d.device_uid,
        "name": d.name,
        "board_type": d.board_type,
        "firmware_version": d.firmware_version,
        "building_id": d.building_id,
        "building_name": d.building.name if d.building else None,
        "description": d.description,
        "protocol": d.protocol,
        "is_active": d.is_active,
        "connection_status": eff_status,
        "last_seen_at": d.last_seen_at,
        "heartbeat_interval_sec": d.heartbeat_interval_sec,
        "api_token_prefix": d.api_token_prefix,
        "has_token": bool(d.api_token_hash),
        "mqtt_topic_example": f"{settings.MQTT_TOPIC_PREFIX}/{d.device_uid}/<sensor_uid>/telemetry",
        "latitude": d.latitude,
        "longitude": d.longitude,
        "sensor_count": len(d.sensors),
        "sensors": [_sensor_to_dict(s) for s in d.sensors],
        "created_at": d.created_at,
    }


def _resolve_telemetry_caller(
    db: Session,
    x_device_token: Optional[str],
    authorization: Optional[str],
    claimed_device_uid: Optional[str] = None,
) -> tuple[Optional[IoTDevice], Optional[User]]:
    """Authenticate either an IoT device via API token or a logged-in user via JWT."""
    candidate_device_token: Optional[str] = None
    candidate_jwt: Optional[str] = None

    if x_device_token:
        candidate_device_token = x_device_token.strip()
    elif authorization and authorization.lower().startswith("bearer "):
        tok = authorization.split(" ", 1)[1].strip()
        if tok.startswith(DEVICE_TOKEN_PREFIX):
            candidate_device_token = tok
        else:
            candidate_jwt = tok

    if candidate_device_token:
        prefix = candidate_device_token[:16]
        candidates = db.query(IoTDevice).filter(IoTDevice.api_token_prefix == prefix).all()
        for dev in candidates:
            if dev.api_token_hash and verify_device_token(candidate_device_token, dev.api_token_hash):
                return dev, None
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid device API token.",
        )

    if candidate_jwt:
        payload = decode_access_token(candidate_jwt)
        if not payload or "sub" not in payload:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired user token.",
            )
        user = db.query(User).filter(User.id == int(payload["sub"])).first()
        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User account not found or deactivated.",
            )
        return None, user

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Provide either X-Device-Token (IoT hardware) or Authorization Bearer JWT.",
    )


# --- Sensor Type Registry ---
@router.get("/sensor-types")
def list_sensor_types(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = db.query(SensorTypeDefinition).order_by(SensorTypeDefinition.is_builtin.desc(), SensorTypeDefinition.display_name.asc()).all()
    return [
        {
            "id": r.id,
            "type_key": r.type_key,
            "display_name": r.display_name,
            "category": r.category,
            "default_unit": r.default_unit,
            "allowed_units": json.loads(r.allowed_units_json or "[]"),
            "value_min": r.value_min,
            "value_max": r.value_max,
            "description": r.description,
            "is_builtin": r.is_builtin,
        }
        for r in rows
    ]


@router.post("/sensor-types", status_code=status.HTTP_201_CREATED)
def create_sensor_type(
    payload: SensorTypeCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    norm_key = payload.type_key.strip().lower().replace(" ", "_")
    if db.query(SensorTypeDefinition).filter(SensorTypeDefinition.type_key == norm_key).first():
        raise HTTPException(status_code=400, detail=f"Sensor type '{norm_key}' already exists.")
    allowed = payload.allowed_units or [payload.default_unit]
    st = SensorTypeDefinition(
        type_key=norm_key,
        display_name=payload.display_name.strip(),
        category=payload.category,
        default_unit=payload.default_unit.strip(),
        allowed_units_json=json.dumps(allowed),
        value_min=payload.value_min,
        value_max=payload.value_max,
        description=payload.description,
        is_builtin=False,
    )
    db.add(st)
    db.commit()
    db.refresh(st)
    return {
        "id": st.id,
        "type_key": st.type_key,
        "display_name": st.display_name,
        "category": st.category,
        "default_unit": st.default_unit,
        "allowed_units": allowed,
        "value_min": st.value_min,
        "value_max": st.value_max,
        "description": st.description,
        "is_builtin": st.is_builtin,
    }


# --- Devices ---
@router.get("/devices/health")
def get_devices_health(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    q = db.query(IoTDevice)
    if auth_ids is not None:
        q = q.filter(IoTDevice.building_id.in_(auth_ids)) if auth_ids else q.filter(False)
    devices = q.all()
    now = _utcnow()
    counts = {"total": len(devices), "online": 0, "offline": 0, "unknown": 0, "inactive": 0, "active_sensors": 0}
    changed = False
    for d in devices:
        eff = _compute_effective_status(d, now)
        if d.connection_status != eff and eff in ("online", "offline", "unknown"):
            d.connection_status = eff
            changed = True
        counts[eff] = counts.get(eff, 0) + 1
        counts["active_sensors"] += sum(1 for s in d.sensors if s.is_active)
    if changed:
        db.commit()
    return counts


@router.get("/devices")
def list_devices(
    building_id: Optional[int] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    q = db.query(IoTDevice)
    if auth_ids is not None:
        if not auth_ids:
            return []
        q = q.filter(IoTDevice.building_id.in_(auth_ids))
    if building_id is not None:
        if auth_ids is not None and building_id not in auth_ids:
            raise HTTPException(status_code=403, detail="Not authorized for this building.")
        q = q.filter(IoTDevice.building_id == building_id)

    now = _utcnow()
    items = [_device_to_dict(d, now) for d in q.order_by(IoTDevice.created_at.desc()).all()]
    if status_filter:
        items = [i for i in items if i["connection_status"] == status_filter]
    return items


@router.post("/devices", status_code=status.HTTP_201_CREATED)
def create_device(
    payload: DeviceCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    uid = payload.device_uid.strip()
    if db.query(IoTDevice).filter(IoTDevice.device_uid == uid).first():
        raise HTTPException(status_code=400, detail=f"Device ID '{uid}' is already registered.")
    if payload.building_id is not None:
        if not db.query(Building).filter(Building.id == payload.building_id).first():
            raise HTTPException(status_code=404, detail="Assigned building not found.")

    raw_token, token_hash, token_prefix = generate_device_token()
    device = IoTDevice(
        device_uid=uid,
        name=payload.name.strip(),
        board_type=payload.board_type.strip(),
        firmware_version=payload.firmware_version.strip() if payload.firmware_version else None,
        building_id=payload.building_id,
        description=payload.description.strip() if payload.description else None,
        protocol=payload.protocol,
        heartbeat_interval_sec=payload.heartbeat_interval_sec,
        api_token_hash=token_hash,
        api_token_prefix=token_prefix,
        latitude=payload.latitude,
        longitude=payload.longitude,
        metadata_json=json.dumps(payload.metadata) if payload.metadata else None,
        is_active=True,
        connection_status="unknown",
    )
    db.add(device)
    db.commit()
    db.refresh(device)

    result = _device_to_dict(device, _utcnow())
    # Shown ONCE on creation — never stored in plaintext or exposed in subsequent GET requests.
    result["api_token"] = raw_token
    result["token_notice"] = "Copy this device API token now. For security, it will not be shown again."
    return result


@router.get("/devices/{device_id}")
def get_device(
    device_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    device = db.query(IoTDevice).filter(IoTDevice.id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found.")
    auth_ids = get_authorized_building_ids(db, current_user)
    if auth_ids is not None and device.building_id not in auth_ids:
        raise HTTPException(status_code=403, detail="Not authorized to view this device.")
    return _device_to_dict(device, _utcnow())


@router.put("/devices/{device_id}")
def update_device(
    device_id: int,
    payload: DeviceUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    device = db.query(IoTDevice).filter(IoTDevice.id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found.")
    data = payload.model_dump(exclude_unset=True)
    if "building_id" in data and data["building_id"] is not None:
        if not db.query(Building).filter(Building.id == data["building_id"]).first():
            raise HTTPException(status_code=404, detail="Target building not found.")
    for k, v in data.items():
        setattr(device, k, v.strip() if isinstance(v, str) else v)
    db.commit()
    db.refresh(device)
    return _device_to_dict(device, _utcnow())


@router.post("/devices/{device_id}/rotate-token")
def rotate_device_token(
    device_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    device = db.query(IoTDevice).filter(IoTDevice.id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found.")
    raw_token, token_hash, token_prefix = generate_device_token()
    device.api_token_hash = token_hash
    device.api_token_prefix = token_prefix
    db.commit()
    return {
        "device_id": device.id,
        "device_uid": device.device_uid,
        "api_token_prefix": token_prefix,
        "api_token": raw_token,
        "token_notice": "Previous token is immediately invalidated. Save this new token in your device firmware config.",
    }


@router.delete("/devices/{device_id}")
def delete_device(
    device_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    device = db.query(IoTDevice).filter(IoTDevice.id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found.")
    db.delete(device)
    db.commit()
    return {"message": "Device and its sensors deleted successfully."}


# --- Sensors ---
@router.get("/sensors")
def list_sensors(
    device_id: Optional[int] = Query(None),
    building_id: Optional[int] = Query(None),
    sensor_type: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    q = db.query(IoTSensor)
    if device_id is not None:
        q = q.filter(IoTSensor.device_id == device_id)
    if building_id is not None:
        q = q.filter(IoTSensor.building_id == building_id)
    if sensor_type:
        q = q.filter(IoTSensor.sensor_type == sensor_type)
    if auth_ids is not None:
        q = q.filter(IoTSensor.building_id.in_(auth_ids)) if auth_ids else q.filter(False)
    return [_sensor_to_dict(s) for s in q.order_by(IoTSensor.id.desc()).all()]


@router.post("/sensors", status_code=status.HTTP_201_CREATED)
def create_sensor(
    payload: SensorCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    device = db.query(IoTDevice).filter(IoTDevice.id == payload.device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Parent IoT device not found.")
    dup = (
        db.query(IoTSensor)
        .filter(IoTSensor.device_id == device.id, IoTSensor.sensor_uid == payload.sensor_uid.strip())
        .first()
    )
    if dup:
        raise HTTPException(status_code=400, detail="A sensor with this sensor_uid already exists on this device.")
    if payload.meter_id and not db.query(WaterMeter).filter(WaterMeter.id == payload.meter_id).first():
        raise HTTPException(status_code=404, detail="Linked water meter not found.")
    if payload.tank_id and not db.query(WaterTank).filter(WaterTank.id == payload.tank_id).first():
        raise HTTPException(status_code=404, detail="Linked water tank not found.")

    sensor = IoTSensor(
        device_id=device.id,
        sensor_uid=payload.sensor_uid.strip(),
        name=payload.name.strip(),
        sensor_type=payload.sensor_type.strip().lower().replace(" ", "_"),
        unit=payload.unit.strip(),
        building_id=payload.building_id or device.building_id,
        meter_id=payload.meter_id,
        tank_id=payload.tank_id,
        min_threshold=payload.min_threshold,
        max_threshold=payload.max_threshold,
        calibration_offset=payload.calibration_offset,
        calibration_scale=payload.calibration_scale,
        is_active=True,
    )
    db.add(sensor)
    db.commit()
    db.refresh(sensor)
    return _sensor_to_dict(sensor)


@router.put("/sensors/{sensor_id}")
def update_sensor(
    sensor_id: int,
    payload: SensorUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    sensor = db.query(IoTSensor).filter(IoTSensor.id == sensor_id).first()
    if not sensor:
        raise HTTPException(status_code=404, detail="Sensor not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        if k == "sensor_type" and isinstance(v, str):
            v = v.strip().lower().replace(" ", "_")
        elif isinstance(v, str):
            v = v.strip()
        setattr(sensor, k, v)
    db.commit()
    db.refresh(sensor)
    return _sensor_to_dict(sensor)


@router.delete("/sensors/{sensor_id}")
def delete_sensor(
    sensor_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    sensor = db.query(IoTSensor).filter(IoTSensor.id == sensor_id).first()
    if not sensor:
        raise HTTPException(status_code=404, detail="Sensor not found.")
    db.delete(sensor)
    db.commit()
    return {"message": "Sensor deleted successfully."}


# --- Standardized Telemetry Ingestion ---
@router.post("/telemetry", response_model=TelemetryResult)
async def ingest_single_telemetry(
    request: Request,
    x_device_token: Optional[str] = Header(None, alias="X-Device-Token"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: Session = Depends(get_db),
):
    device, user = _resolve_telemetry_caller(db, x_device_token, authorization)

    rate_key = f"dev:{device.id}" if device else f"usr:{user.id}"
    if not telemetry_limiter.allow(rate_key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Telemetry rate limit exceeded. Please throttle requests.",
        )

    try:
        raw_body = await request.json()
        payload = http_adapter.parse_raw(
            raw_body,
            default_device_uid=device.device_uid if device else None,
        )
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Invalid telemetry payload: {exc}")

    # Staff users can only submit telemetry for buildings assigned to them
    if user and user.role != "admin" and payload.building_id is not None:
        auth_ids = get_authorized_building_ids(db, user) or []
        if payload.building_id not in auth_ids:
            raise HTTPException(status_code=403, detail="Not authorized for this building.")

    result = ingest_telemetry(
        db=db,
        payload=payload,
        authenticated_device=device,
        bypass_device_auth=bool(user is not None),
        recorded_by_user_id=user.id if user else None,
    )
    if result.status == "rejected":
        raise HTTPException(status_code=400, detail=result.message)
    return result


@router.post("/telemetry/batch")
def ingest_batch_telemetry(
    batch: TelemetryBatchPayload,
    x_device_token: Optional[str] = Header(None, alias="X-Device-Token"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: Session = Depends(get_db),
):
    device, user = _resolve_telemetry_caller(db, x_device_token, authorization)
    rate_key = f"dev:{device.id}" if device else f"usr:{user.id}"
    if not telemetry_limiter.allow(rate_key):
        raise HTTPException(status_code=429, detail="Telemetry rate limit exceeded.")

    results = [
        ingest_telemetry(
            db=db,
            payload=item,
            authenticated_device=device,
            bypass_device_auth=bool(user is not None),
            recorded_by_user_id=user.id if user else None,
        ).model_dump()
        for item in batch.readings
    ]
    return {
        "total": len(results),
        "accepted": sum(1 for r in results if r["status"] in ("accepted", "delayed")),
        "duplicates": sum(1 for r in results if r["status"] == "duplicate"),
        "rejected": sum(1 for r in results if r["status"] == "rejected"),
        "results": results,
    }


@router.get("/telemetry")
def list_telemetry_events(
    device_uid: Optional[str] = Query(None),
    sensor_uid: Optional[str] = Query(None),
    sensor_type: Optional[str] = Query(None),
    data_source: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    limit: int = Query(50, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    q = db.query(TelemetryEvent)
    if auth_ids is not None:
        q = q.filter(TelemetryEvent.building_id.in_(auth_ids)) if auth_ids else q.filter(False)
    if device_uid:
        q = q.filter(TelemetryEvent.device_uid == device_uid)
    if sensor_uid:
        q = q.filter(TelemetryEvent.sensor_uid == sensor_uid)
    if sensor_type:
        q = q.filter(TelemetryEvent.sensor_type == sensor_type)
    if data_source:
        q = q.filter(TelemetryEvent.data_source == data_source)
    if status_filter:
        q = q.filter(TelemetryEvent.status == status_filter)

    rows = q.order_by(TelemetryEvent.received_at.desc(), TelemetryEvent.id.desc()).limit(limit).all()
    return [
        {
            "id": r.id,
            "event_id": r.event_id,
            "device_uid": r.device_uid,
            "sensor_uid": r.sensor_uid,
            "sensor_type": r.sensor_type,
            "building_id": r.building_id,
            "timestamp": r.timestamp,
            "received_at": r.received_at,
            "raw_value": r.raw_value,
            "calibrated_value": r.calibrated_value,
            "unit": r.unit,
            "data_source": r.data_source,
            "status": r.status,
            "rejection_reason": r.rejection_reason,
            "latitude": r.latitude,
            "longitude": r.longitude,
        }
        for r in rows
    ]

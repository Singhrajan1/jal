"""System health status endpoint reporting backend, DB, MQTT, SSE, and device connectivity."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.iot.adapters.mqtt_adapter import mqtt_service
from app.models import IoTDevice, IoTSensor, User, WaterTank
from app.services.realtime import event_bus

router = APIRouter(prefix="/api/system", tags=["System Health"])


@router.get("/health")
def system_health(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    db_ok = False
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    devices = db.query(IoTDevice).all()
    online = 0
    offline = 0
    for d in devices:
        if not d.is_active:
            continue
        if not d.last_seen_at:
            offline += 1
            continue
        timeout_sec = max(60.0, d.heartbeat_interval_sec * settings.DEVICE_OFFLINE_MULTIPLIER)
        if (now - d.last_seen_at).total_seconds() <= timeout_sec:
            online += 1
        else:
            offline += 1

    return {
        "status": "healthy" if db_ok else "degraded",
        "timestamp": now.isoformat(),
        "backend": {"status": "online", "environment": settings.ENVIRONMENT, "version": "2.0.0"},
        "database": {"status": "connected" if db_ok else "error", "engine": "sqlite" if settings.DATABASE_URL.startswith("sqlite") else "sql"},
        "realtime": {"protocol": "sse", "connected_clients": event_bus.subscriber_count()},
        "mqtt": mqtt_service.status(),
        "iot": {
            "total_devices": len(devices),
            "online_devices": online,
            "offline_or_unknown_devices": offline,
            "total_sensors": db.query(IoTSensor).count(),
            "active_sensors": db.query(IoTSensor).filter(IoTSensor.is_active.is_(True)).count(),
            "total_tanks": db.query(WaterTank).count(),
        },
        "map_provider": settings.MAP_PROVIDER,
    }

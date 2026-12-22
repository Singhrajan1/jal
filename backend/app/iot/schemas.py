"""Standardized telemetry payload schema shared by all microcontrollers and protocols."""

from datetime import datetime, timezone
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator


class GeoCoordinates(BaseModel):
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)


class TelemetryPayload(BaseModel):
    """Canonical sensor reading payload independent of ESP32/ESP8266/Arduino/Raspberry Pi hardware."""

    device_id: str = Field(..., min_length=1, max_length=80, description="Registered device UID (e.g. ESP32-TANK-01)")
    sensor_id: str = Field(..., min_length=1, max_length=80, description="Sensor UID under the device (e.g. ULTRA-01)")
    sensor_type: str = Field(..., min_length=1, max_length=60, description="Registered sensor type key")
    building_id: Optional[int] = Field(None, description="Optional building ID override")
    timestamp: Optional[datetime] = Field(None, description="ISO-8601 measurement timestamp (defaults to UTC now)")
    value: float = Field(..., description="Measured numeric value")
    unit: str = Field(..., min_length=1, max_length=24, description="Measurement unit (L, kL, %, cm, bar, bool, etc.)")
    data_source: Literal["sensor", "manual", "simulation", "import"] = "sensor"
    coordinates: Optional[GeoCoordinates] = None
    metadata: Optional[dict[str, Any]] = None
    event_id: Optional[str] = Field(None, max_length=120, description="Unique ID for duplicate event suppression")

    @field_validator("device_id", "sensor_id", "unit")
    @classmethod
    def strip_text(cls, v: str) -> str:
        val = v.strip()
        if not val:
            raise ValueError("Field cannot be empty")
        return val

    @field_validator("sensor_type")
    @classmethod
    def normalize_sensor_type(cls, v: str) -> str:
        val = v.strip().lower().replace(" ", "_")
        if not val:
            raise ValueError("sensor_type cannot be empty")
        return val

    @field_validator("value")
    @classmethod
    def reject_nan_inf(cls, v: float) -> float:
        import math
        if math.isnan(v) or math.isinf(v):
            raise ValueError("Measurement value must be a finite number")
        return v

    def resolved_timestamp_utc(self) -> datetime:
        if self.timestamp is None:
            return datetime.now(timezone.utc).replace(tzinfo=None)
        if self.timestamp.tzinfo is not None:
            return self.timestamp.astimezone(timezone.utc).replace(tzinfo=None)
        return self.timestamp


class TelemetryBatchPayload(BaseModel):
    readings: list[TelemetryPayload] = Field(..., min_length=1, max_length=200)


class TelemetryResult(BaseModel):
    status: Literal["accepted", "duplicate", "rejected", "delayed"]
    event_db_id: Optional[int] = None
    event_id: Optional[str] = None
    device_uid: str
    sensor_uid: str
    sensor_type: str
    raw_value: float
    calibrated_value: Optional[float] = None
    unit: str
    data_source: str
    message: str
    alerts_generated: int = 0
    tank_updated: Optional[int] = None
    reading_updated: Optional[int] = None

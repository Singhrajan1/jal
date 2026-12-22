from datetime import datetime, date, timezone
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(180), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="staff", index=True)  # "admin" | "staff"
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    assigned_buildings = relationship("Building", back_populates="assigned_staff")
    recorded_readings = relationship("WaterReading", back_populates="recorder")


class Building(Base):
    __tablename__ = "buildings"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), nullable=False, index=True)
    address = Column(String(300), nullable=False)
    building_type = Column(String(60), nullable=False, index=True)
    floors = Column(Integer, nullable=False, default=1)
    assigned_staff_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    daily_usage_limit = Column(Float, nullable=False, default=5000.0)  # Stored in Litres (L)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    assigned_staff = relationship("User", back_populates="assigned_buildings")
    meters = relationship("WaterMeter", back_populates="building", cascade="all, delete-orphan")
    alerts = relationship("Alert", back_populates="building", cascade="all, delete-orphan")
    conservation_scores = relationship(
        "ConservationScore", back_populates="building", cascade="all, delete-orphan"
    )


class WaterMeter(Base):
    __tablename__ = "water_meters"

    id = Column(Integer, primary_key=True, index=True)
    meter_number = Column(String(60), unique=True, index=True, nullable=False)
    meter_name = Column(String(150), nullable=False)
    building_id = Column(Integer, ForeignKey("buildings.id", ondelete="CASCADE"), nullable=False, index=True)
    installation_date = Column(Date, nullable=False, default=date.today)
    meter_type = Column(String(30), nullable=False, default="Cumulative")  # "Cumulative" | "Direct"
    unit = Column(String(10), nullable=False, default="L")  # "L" | "kL"
    status = Column(String(20), nullable=False, default="Active", index=True)  # "Active" | "Inactive" | "Maintenance"
    created_at = Column(DateTime, nullable=False, default=utcnow)

    building = relationship("Building", back_populates="meters")
    readings = relationship(
        "WaterReading", back_populates="meter", cascade="all, delete-orphan", order_by="WaterReading.reading_date"
    )
    alerts = relationship("Alert", back_populates="meter")


class WaterReading(Base):
    __tablename__ = "water_readings"
    __table_args__ = (
        UniqueConstraint("meter_id", "reading_date", name="uq_meter_reading_date"),
        Index("ix_water_readings_meter_date", "meter_id", "reading_date"),
    )

    id = Column(Integer, primary_key=True, index=True)
    meter_id = Column(Integer, ForeignKey("water_meters.id", ondelete="CASCADE"), nullable=False, index=True)
    reading_value = Column(Float, nullable=False)  # Value in meter's unit
    consumption = Column(Float, nullable=False, default=0.0)  # Canonical consumption in Litres (L)
    reading_date = Column(Date, nullable=False, index=True)
    remarks = Column(Text, nullable=True)
    is_reset = Column(Boolean, nullable=False, default=False)
    source = Column(String(30), nullable=False, default="manual")  # "manual" | "sensor" | "import" | "simulation"
    recorded_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    meter = relationship("WaterMeter", back_populates="readings")
    recorder = relationship("User", back_populates="recorded_readings")


class Alert(Base):
    __tablename__ = "alerts"
    __table_args__ = (
        Index("ix_alerts_building_status", "building_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    building_id = Column(Integer, ForeignKey("buildings.id", ondelete="CASCADE"), nullable=False, index=True)
    meter_id = Column(Integer, ForeignKey("water_meters.id", ondelete="SET NULL"), nullable=True, index=True)
    device_id = Column(Integer, ForeignKey("iot_devices.id", ondelete="SET NULL"), nullable=True, index=True)
    sensor_id = Column(Integer, ForeignKey("iot_sensors.id", ondelete="SET NULL"), nullable=True, index=True)
    tank_id = Column(Integer, ForeignKey("water_tanks.id", ondelete="SET NULL"), nullable=True, index=True)
    pipeline_id = Column(Integer, ForeignKey("pipelines.id", ondelete="SET NULL"), nullable=True, index=True)
    event_key = Column(String(160), nullable=True, index=True)  # Stable key for sound deduplication
    alert_type = Column(String(50), nullable=False, index=True)
    severity = Column(String(20), nullable=False, default="medium")  # "low" | "medium" | "high" | "critical"
    description = Column(Text, nullable=False)
    status = Column(String(20), nullable=False, default="New", index=True)  # "New" | "Acknowledged" | "Resolved"
    resolution_notes = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)
    resolved_at = Column(DateTime, nullable=True)

    building = relationship("Building", back_populates="alerts")
    meter = relationship("WaterMeter", back_populates="alerts")


class ConservationScore(Base):
    __tablename__ = "conservation_scores"
    __table_args__ = (
        Index("ix_scores_building_date", "building_id", "calculation_date"),
    )

    id = Column(Integer, primary_key=True, index=True)
    building_id = Column(Integer, ForeignKey("buildings.id", ondelete="CASCADE"), nullable=False, index=True)
    score = Column(Float, nullable=False)
    score_breakdown = Column(Text, nullable=False)  # JSON string detailing deterministic formula components
    calculation_date = Column(Date, nullable=False, default=date.today, index=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    building = relationship("Building", back_populates="conservation_scores")


class WaterSavingTip(Base):
    __tablename__ = "water_saving_tips"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(160), nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(60), nullable=False, index=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)


class ApplicationSetting(Base):
    __tablename__ = "application_settings"

    id = Column(Integer, primary_key=True, index=True)
    setting_key = Column(String(100), unique=True, index=True, nullable=False)
    setting_value = Column(String(500), nullable=False)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)


# --- Hardware-Ready IoT Models ---
class SensorTypeDefinition(Base):
    """Extensible registry of supported sensor categories so new sensors need no schema rewrite."""
    __tablename__ = "sensor_type_definitions"

    id = Column(Integer, primary_key=True, index=True)
    type_key = Column(String(60), unique=True, index=True, nullable=False)
    display_name = Column(String(120), nullable=False)
    category = Column(String(40), nullable=False, default="custom")  # flow|level|pressure|leak|quality|custom
    default_unit = Column(String(24), nullable=False)
    allowed_units_json = Column(Text, nullable=False, default="[]")  # JSON array of strings
    value_min = Column(Float, nullable=True)
    value_max = Column(Float, nullable=True)
    description = Column(Text, nullable=True)
    is_builtin = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=utcnow)


class IoTDevice(Base):
    """Hardware-independent IoT device (ESP32, ESP8266, Arduino, Raspberry Pi, or custom board)."""
    __tablename__ = "iot_devices"

    id = Column(Integer, primary_key=True, index=True)
    device_uid = Column(String(80), unique=True, index=True, nullable=False)
    name = Column(String(150), nullable=False)
    board_type = Column(String(60), nullable=False, default="ESP32")
    firmware_version = Column(String(40), nullable=True)
    building_id = Column(Integer, ForeignKey("buildings.id", ondelete="SET NULL"), nullable=True, index=True)
    description = Column(Text, nullable=True)
    protocol = Column(String(20), nullable=False, default="http")  # "http" | "mqtt" | "both"
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    connection_status = Column(String(20), nullable=False, default="unknown", index=True)  # online|offline|degraded|unknown
    last_seen_at = Column(DateTime, nullable=True, index=True)
    heartbeat_interval_sec = Column(Integer, nullable=False, default=300)
    api_token_hash = Column(String(255), nullable=True)  # Salted hash only; never expose raw token
    api_token_prefix = Column(String(24), nullable=True)  # Safe non-secret identifier for UI display
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    building = relationship("Building")
    sensors = relationship("IoTSensor", back_populates="device", cascade="all, delete-orphan")


class WaterTank(Base):
    """Smart water storage tank monitored via ultrasonic/level sensor or manual readings."""
    __tablename__ = "water_tanks"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(60), unique=True, index=True, nullable=False)
    name = Column(String(150), nullable=False)
    building_id = Column(Integer, ForeignKey("buildings.id", ondelete="SET NULL"), nullable=True, index=True)
    location_name = Column(String(200), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    capacity_litres = Column(Float, nullable=False)
    current_volume_litres = Column(Float, nullable=False, default=0.0)
    current_level_pct = Column(Float, nullable=False, default=0.0)
    height_cm = Column(Float, nullable=True)  # Physical inner tank height for ultrasonic distance conversion
    sensor_dead_zone_cm = Column(Float, nullable=False, default=0.0)  # Blind zone / mount offset above full mark
    full_threshold_pct = Column(Float, nullable=False, default=95.0)
    approaching_full_pct = Column(Float, nullable=False, default=85.0)
    low_threshold_pct = Column(Float, nullable=False, default=20.0)
    empty_threshold_pct = Column(Float, nullable=False, default=5.0)
    status = Column(String(30), nullable=False, default="unknown", index=True)
    last_data_source = Column(String(30), nullable=False, default="none")  # none|manual|sensor|simulation
    last_updated_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    building = relationship("Building")
    readings = relationship(
        "TankReading", back_populates="tank", cascade="all, delete-orphan", order_by="TankReading.recorded_at.desc()"
    )


class IoTSensor(Base):
    """Individual sensor attached to an IoTDevice; can be linked to a WaterMeter or WaterTank."""
    __tablename__ = "iot_sensors"
    __table_args__ = (
        UniqueConstraint("device_id", "sensor_uid", name="uq_device_sensor_uid"),
    )

    id = Column(Integer, primary_key=True, index=True)
    device_id = Column(Integer, ForeignKey("iot_devices.id", ondelete="CASCADE"), nullable=False, index=True)
    sensor_uid = Column(String(80), nullable=False, index=True)
    name = Column(String(150), nullable=False)
    sensor_type = Column(String(60), nullable=False, index=True)
    unit = Column(String(24), nullable=False)
    building_id = Column(Integer, ForeignKey("buildings.id", ondelete="SET NULL"), nullable=True, index=True)
    meter_id = Column(Integer, ForeignKey("water_meters.id", ondelete="SET NULL"), nullable=True, index=True)
    tank_id = Column(Integer, ForeignKey("water_tanks.id", ondelete="SET NULL"), nullable=True, index=True)
    min_threshold = Column(Float, nullable=True)
    max_threshold = Column(Float, nullable=True)
    calibration_offset = Column(Float, nullable=False, default=0.0)
    calibration_scale = Column(Float, nullable=False, default=1.0)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    last_value = Column(Float, nullable=True)
    last_reading_at = Column(DateTime, nullable=True)
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    device = relationship("IoTDevice", back_populates="sensors")
    building = relationship("Building")
    meter = relationship("WaterMeter")
    tank = relationship("WaterTank")


class TelemetryEvent(Base):
    """Immutable audit log of all standardized telemetry events (accepted, duplicate, rejected, delayed)."""
    __tablename__ = "telemetry_events"
    __table_args__ = (
        Index("ix_telemetry_device_time", "device_id", "timestamp"),
        Index("ix_telemetry_sensor_time", "sensor_id", "timestamp"),
    )

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(String(120), unique=True, nullable=True, index=True)
    device_id = Column(Integer, ForeignKey("iot_devices.id", ondelete="SET NULL"), nullable=True, index=True)
    device_uid = Column(String(80), nullable=False, index=True)
    sensor_id = Column(Integer, ForeignKey("iot_sensors.id", ondelete="SET NULL"), nullable=True, index=True)
    sensor_uid = Column(String(80), nullable=False, index=True)
    sensor_type = Column(String(60), nullable=False, index=True)
    building_id = Column(Integer, ForeignKey("buildings.id", ondelete="SET NULL"), nullable=True, index=True)
    timestamp = Column(DateTime, nullable=False, index=True)
    received_at = Column(DateTime, nullable=False, default=utcnow)
    raw_value = Column(Float, nullable=False)
    calibrated_value = Column(Float, nullable=False)
    unit = Column(String(24), nullable=False)
    data_source = Column(String(30), nullable=False, default="sensor", index=True)  # sensor|manual|simulation|import
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    metadata_json = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="accepted", index=True)  # accepted|duplicate|rejected|delayed
    rejection_reason = Column(Text, nullable=True)


class TankReading(Base):
    """Historical water tank level and volume measurements."""
    __tablename__ = "tank_readings"

    id = Column(Integer, primary_key=True, index=True)
    tank_id = Column(Integer, ForeignKey("water_tanks.id", ondelete="CASCADE"), nullable=False, index=True)
    sensor_id = Column(Integer, ForeignKey("iot_sensors.id", ondelete="SET NULL"), nullable=True)
    volume_litres = Column(Float, nullable=False)
    level_pct = Column(Float, nullable=False)
    raw_distance_cm = Column(Float, nullable=True)
    data_source = Column(String(30), nullable=False, default="manual", index=True)  # manual|sensor|simulation
    recorded_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    remarks = Column(Text, nullable=True)
    recorded_at = Column(DateTime, nullable=False, default=utcnow, index=True)

    tank = relationship("WaterTank", back_populates="readings")


class DistributionNode(Base):
    """Geographical node in the water distribution network (source, pump station, tank, junction, building, meter)."""
    __tablename__ = "distribution_nodes"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(60), unique=True, index=True, nullable=False)
    name = Column(String(150), nullable=False)
    node_type = Column(String(30), nullable=False, default="junction", index=True)  # source|pump_station|tank|junction|building|meter
    building_id = Column(Integer, ForeignKey("buildings.id", ondelete="SET NULL"), nullable=True, index=True)
    tank_id = Column(Integer, ForeignKey("water_tanks.id", ondelete="SET NULL"), nullable=True)
    meter_id = Column(Integer, ForeignKey("water_meters.id", ondelete="SET NULL"), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    building = relationship("Building")
    tank = relationship("WaterTank")
    meter = relationship("WaterMeter")


class Pipeline(Base):
    """Directed pipeline connection between two DistributionNodes for dispatched vs received tracking."""
    __tablename__ = "pipelines"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(60), unique=True, index=True, nullable=False)
    name = Column(String(150), nullable=False)
    from_node_id = Column(Integer, ForeignKey("distribution_nodes.id", ondelete="CASCADE"), nullable=False, index=True)
    to_node_id = Column(Integer, ForeignKey("distribution_nodes.id", ondelete="CASCADE"), nullable=False, index=True)
    length_meters = Column(Float, nullable=True)
    diameter_mm = Column(Float, nullable=True)
    material = Column(String(60), nullable=True)
    waypoints_json = Column(Text, nullable=True)  # JSON array of [lat, lng]
    loss_threshold_pct = Column(Float, nullable=False, default=5.0)
    loss_tolerance_litres = Column(Float, nullable=False, default=20.0)
    source_sensor_id = Column(Integer, ForeignKey("iot_sensors.id", ondelete="SET NULL"), nullable=True)
    dest_sensor_id = Column(Integer, ForeignKey("iot_sensors.id", ondelete="SET NULL"), nullable=True)
    pressure_sensor_id = Column(Integer, ForeignKey("iot_sensors.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(30), nullable=False, default="no_data", index=True)  # normal|warning|loss_detected|no_data|inactive
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    from_node = relationship("DistributionNode", foreign_keys=[from_node_id])
    to_node = relationship("DistributionNode", foreign_keys=[to_node_id])
    records = relationship(
        "DistributionRecord", back_populates="pipeline", cascade="all, delete-orphan", order_by="DistributionRecord.period_end.desc()"
    )


class DistributionRecord(Base):
    """Historical water dispatch vs receipt comparison record for a Pipeline."""
    __tablename__ = "distribution_records"

    id = Column(Integer, primary_key=True, index=True)
    pipeline_id = Column(Integer, ForeignKey("pipelines.id", ondelete="CASCADE"), nullable=False, index=True)
    period_start = Column(DateTime, nullable=False)
    period_end = Column(DateTime, nullable=False, index=True)
    dispatched_litres = Column(Float, nullable=False)
    received_litres = Column(Float, nullable=False)
    water_loss_litres = Column(Float, nullable=False)
    water_loss_pct = Column(Float, nullable=False)
    status = Column(String(30), nullable=False, default="normal", index=True)  # normal|warning|loss_detected|invalid
    data_source = Column(String(30), nullable=False, default="manual")  # manual|sensor|simulation
    notes = Column(Text, nullable=True)
    recorded_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    pipeline = relationship("Pipeline", back_populates="records")

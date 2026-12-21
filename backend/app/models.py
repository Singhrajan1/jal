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

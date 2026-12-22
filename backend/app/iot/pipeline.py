"""Centralized hardware-independent telemetry ingestion pipeline.

All microcontrollers (ESP32, ESP8266, Arduino, Raspberry Pi), protocols (HTTP, MQTT),
manual entries, and simulations flow through ingest_telemetry().
"""

import json
from datetime import datetime, timedelta, timezone
from typing import Optional
from sqlalchemy.orm import Session
from app.config import settings
from app.iot.schemas import TelemetryPayload, TelemetryResult
from app.models import (
    Alert,
    Building,
    IoTDevice,
    IoTSensor,
    SensorTypeDefinition,
    TelemetryEvent,
    WaterMeter,
    WaterReading,
    WaterTank,
)
from app.services.alerts import evaluate_building_alerts, get_alert_settings, is_auto_evaluate_alerts_enabled
from app.services.readings import recalculate_meter_consumptions
from app.services.realtime import event_bus
from app.services.tanks import record_tank_reading


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _create_sensor_alert_if_unique(
    db: Session,
    building_id: Optional[int],
    device_id: Optional[int],
    sensor_id: Optional[int],
    alert_type: str,
    severity: str,
    description: str,
) -> Optional[Alert]:
    if not building_id:
        return None
    event_key = f"sensor:{sensor_id or device_id}:{alert_type}"
    existing = (
        db.query(Alert)
        .filter(Alert.event_key == event_key, Alert.status.in_(["New", "Acknowledged"]))
        .first()
    )
    if existing:
        return None
    alert = Alert(
        building_id=building_id,
        device_id=device_id,
        sensor_id=sensor_id,
        event_key=event_key,
        alert_type=alert_type,
        severity=severity,
        description=description,
        status="New",
    )
    db.add(alert)
    db.flush()
    return alert


def ingest_telemetry(
    db: Session,
    payload: TelemetryPayload,
    authenticated_device: Optional[IoTDevice] = None,
    bypass_device_auth: bool = False,
    recorded_by_user_id: Optional[int] = None,
) -> TelemetryResult:
    """Validate, deduplicate, calibrate, store, route, alert, and broadcast a single reading."""
    now = _utcnow()
    ts = payload.resolved_timestamp_utc()
    meta_json = json.dumps(payload.metadata) if payload.metadata else None
    lat = payload.coordinates.latitude if payload.coordinates else None
    lng = payload.coordinates.longitude if payload.coordinates else None

    # 1. Duplicate detection via event_id
    if payload.event_id:
        dup = (
            db.query(TelemetryEvent)
            .filter(TelemetryEvent.event_id == payload.event_id)
            .first()
        )
        if dup:
            return TelemetryResult(
                status="duplicate",
                event_db_id=dup.id,
                event_id=payload.event_id,
                device_uid=payload.device_id,
                sensor_uid=payload.sensor_id,
                sensor_type=payload.sensor_type,
                raw_value=payload.value,
                calibrated_value=dup.calibrated_value,
                unit=payload.unit,
                data_source=payload.data_source,
                message=f"Duplicate event_id '{payload.event_id}' ignored safely.",
            )

    # 2. Resolve device
    device = authenticated_device or (
        db.query(IoTDevice).filter(IoTDevice.device_uid == payload.device_id).first()
    )
    if device and not device.is_active and not bypass_device_auth:
        ev = TelemetryEvent(
            event_id=payload.event_id,
            device_id=device.id,
            device_uid=payload.device_id,
            sensor_uid=payload.sensor_id,
            sensor_type=payload.sensor_type,
            building_id=payload.building_id or device.building_id,
            timestamp=ts,
            received_at=now,
            raw_value=payload.value,
            calibrated_value=payload.value,
            unit=payload.unit,
            data_source=payload.data_source,
            latitude=lat,
            longitude=lng,
            metadata_json=meta_json,
            status="rejected",
            rejection_reason="Device is deactivated.",
        )
        db.add(ev)
        db.commit()
        return TelemetryResult(
            status="rejected",
            event_db_id=ev.id,
            event_id=payload.event_id,
            device_uid=payload.device_id,
            sensor_uid=payload.sensor_id,
            sensor_type=payload.sensor_type,
            raw_value=payload.value,
            unit=payload.unit,
            data_source=payload.data_source,
            message="Device is deactivated and cannot submit telemetry.",
        )

    # Prevent spoofing another device when authenticated with a device token
    if authenticated_device and payload.device_id != authenticated_device.device_uid:
        return TelemetryResult(
            status="rejected",
            event_id=payload.event_id,
            device_uid=payload.device_id,
            sensor_uid=payload.sensor_id,
            sensor_type=payload.sensor_type,
            raw_value=payload.value,
            unit=payload.unit,
            data_source=payload.data_source,
            message="Authenticated device token does not match payload device_id.",
        )

    # 3. Validate sensor type definition (extensible registry)
    type_def = (
        db.query(SensorTypeDefinition)
        .filter(SensorTypeDefinition.type_key == payload.sensor_type)
        .first()
    )
    if type_def:
        if type_def.value_min is not None and payload.value < type_def.value_min:
            ev = TelemetryEvent(
                event_id=payload.event_id,
                device_id=device.id if device else None,
                device_uid=payload.device_id,
                sensor_uid=payload.sensor_id,
                sensor_type=payload.sensor_type,
                building_id=payload.building_id or (device.building_id if device else None),
                timestamp=ts,
                received_at=now,
                raw_value=payload.value,
                calibrated_value=payload.value,
                unit=payload.unit,
                data_source=payload.data_source,
                latitude=lat,
                longitude=lng,
                metadata_json=meta_json,
                status="rejected",
                rejection_reason=f"Value {payload.value} is below minimum {type_def.value_min} for {payload.sensor_type}.",
            )
            db.add(ev)
            db.commit()
            return TelemetryResult(
                status="rejected",
                event_db_id=ev.id,
                event_id=payload.event_id,
                device_uid=payload.device_id,
                sensor_uid=payload.sensor_id,
                sensor_type=payload.sensor_type,
                raw_value=payload.value,
                unit=payload.unit,
                data_source=payload.data_source,
                message=ev.rejection_reason or "Value out of range.",
            )
        if type_def.value_max is not None and payload.value > type_def.value_max:
            ev = TelemetryEvent(
                event_id=payload.event_id,
                device_id=device.id if device else None,
                device_uid=payload.device_id,
                sensor_uid=payload.sensor_id,
                sensor_type=payload.sensor_type,
                building_id=payload.building_id or (device.building_id if device else None),
                timestamp=ts,
                received_at=now,
                raw_value=payload.value,
                calibrated_value=payload.value,
                unit=payload.unit,
                data_source=payload.data_source,
                latitude=lat,
                longitude=lng,
                metadata_json=meta_json,
                status="rejected",
                rejection_reason=f"Value {payload.value} exceeds maximum {type_def.value_max} for {payload.sensor_type}.",
            )
            db.add(ev)
            db.commit()
            return TelemetryResult(
                status="rejected",
                event_db_id=ev.id,
                event_id=payload.event_id,
                device_uid=payload.device_id,
                sensor_uid=payload.sensor_id,
                sensor_type=payload.sensor_type,
                raw_value=payload.value,
                unit=payload.unit,
                data_source=payload.data_source,
                message=ev.rejection_reason or "Value out of range.",
            )

    # 4. Resolve sensor & calibrate value
    sensor: Optional[IoTSensor] = None
    if device:
        sensor = (
            db.query(IoTSensor)
            .filter(IoTSensor.device_id == device.id, IoTSensor.sensor_uid == payload.sensor_id)
            .first()
        )
        if sensor and not sensor.is_active and not bypass_device_auth:
            return TelemetryResult(
                status="rejected",
                event_id=payload.event_id,
                device_uid=payload.device_id,
                sensor_uid=payload.sensor_id,
                sensor_type=payload.sensor_type,
                raw_value=payload.value,
                unit=payload.unit,
                data_source=payload.data_source,
                message="Sensor is deactivated.",
            )

    if sensor:
        calibrated = round((payload.value * (sensor.calibration_scale or 1.0)) + (sensor.calibration_offset or 0.0), 4)
    else:
        calibrated = payload.value

    # Determine delayed status
    is_delayed = (now - ts) > timedelta(seconds=settings.IOT_DELAYED_THRESHOLD_SECONDS)
    event_status = "delayed" if is_delayed else "accepted"

    building_id = (
        payload.building_id
        or (sensor.building_id if sensor else None)
        or (device.building_id if device else None)
    )

    ev = TelemetryEvent(
        event_id=payload.event_id,
        device_id=device.id if device else None,
        device_uid=payload.device_id,
        sensor_id=sensor.id if sensor else None,
        sensor_uid=payload.sensor_id,
        sensor_type=payload.sensor_type,
        building_id=building_id,
        timestamp=ts,
        received_at=now,
        raw_value=payload.value,
        calibrated_value=calibrated,
        unit=payload.unit,
        data_source=payload.data_source,
        latitude=lat,
        longitude=lng,
        metadata_json=meta_json,
        status=event_status,
    )
    db.add(ev)

    # 5. Update device & sensor live health timestamps
    if device:
        device.last_seen_at = now
        device.connection_status = "online"
        if lat is not None and lng is not None:
            device.latitude = lat
            device.longitude = lng
    if sensor:
        sensor.last_value = calibrated
        sensor.last_reading_at = ts

    db.flush()

    alerts_generated = 0
    tank_updated_id: Optional[int] = None
    reading_updated_id: Optional[int] = None
    created_sensor_alerts: list[Alert] = []

    # 6. Automatic routing based on sensor link (hardware-independent!)
    if sensor and sensor.tank_id:
        tank = db.query(WaterTank).filter(WaterTank.id == sensor.tank_id).first()
        if tank:
            try:
                _t_reading, t_alerts = record_tank_reading(
                    db=db,
                    tank=tank,
                    value=calibrated,
                    unit=payload.unit,
                    data_source=payload.data_source,
                    sensor_id=sensor.id,
                    recorded_by=recorded_by_user_id,
                    remarks=f"Auto-ingested from {payload.device_id}/{payload.sensor_id}",
                    recorded_at=ts,
                    auto_alert=True,
                )
                tank_updated_id = tank.id
                alerts_generated += len(t_alerts)
            except ValueError as exc:
                ev.rejection_reason = f"Tank update skipped: {exc}"

    if sensor and sensor.meter_id and payload.sensor_type == "water_flow":
        meter = db.query(WaterMeter).filter(WaterMeter.id == sensor.meter_id).first()
        if meter:
            reading_date = ts.date()
            # Convert reading into meter unit if needed
            meter_val = calibrated
            if meter.unit == "kL" and payload.unit == "L":
                meter_val = calibrated / 1000.0
            elif meter.unit == "L" and payload.unit == "kL":
                meter_val = calibrated * 1000.0

            existing_r = (
                db.query(WaterReading)
                .filter(WaterReading.meter_id == meter.id, WaterReading.reading_date == reading_date)
                .first()
            )
            if existing_r:
                if meter.meter_type == "Direct":
                    existing_r.reading_value = round(existing_r.reading_value + meter_val, 2)
                else:
                    if meter_val >= existing_r.reading_value:
                        existing_r.reading_value = round(meter_val, 2)
                existing_r.source = payload.data_source
                existing_r.remarks = f"Updated via {payload.device_id}/{payload.sensor_id} ({payload.data_source})"
                reading_obj = existing_r
            else:
                reading_obj = WaterReading(
                    meter_id=meter.id,
                    reading_value=round(meter_val, 2),
                    consumption=0.0,
                    reading_date=reading_date,
                    remarks=f"Ingested via {payload.device_id}/{payload.sensor_id} ({payload.data_source})",
                    is_reset=False,
                    source=payload.data_source,
                    recorded_by=recorded_by_user_id,
                )
                db.add(reading_obj)
            db.flush()
            recalculate_meter_consumptions(db, meter)
            reading_updated_id = reading_obj.id

            if is_auto_evaluate_alerts_enabled(db):
                building = db.query(Building).filter(Building.id == meter.building_id).first()
                if building:
                    new_b_alerts = evaluate_building_alerts(
                        db, building, reference_date=reading_date, cfg=get_alert_settings(db)
                    )
                    alerts_generated += len(new_b_alerts)
                    created_sensor_alerts.extend(new_b_alerts)

            event_bus.publish(
                "reading_created",
                {
                    "id": reading_obj.id,
                    "meter_id": meter.id,
                    "building_id": meter.building_id,
                    "reading_value": reading_obj.reading_value,
                    "consumption": reading_obj.consumption,
                    "reading_date": reading_obj.reading_date.isoformat(),
                    "source": payload.data_source,
                },
                building_id=meter.building_id,
            )

    # 7. Sensor threshold & hardware leak-detection alerts
    if sensor and payload.sensor_type == "leak_detection" and calibrated >= 1:
        a = _create_sensor_alert_if_unique(
            db, building_id, device.id if device else None, sensor.id,
            "sensor_leak_detected", "critical",
            f"Physical leak sensor '{sensor.name}' ({payload.device_id}/{payload.sensor_id}) reported moisture/leakage ({calibrated} {payload.unit}). [source: {payload.data_source}]",
        )
        if a:
            created_sensor_alerts.append(a)
            alerts_generated += 1

    if sensor and sensor.max_threshold is not None and calibrated > sensor.max_threshold:
        a = _create_sensor_alert_if_unique(
            db, building_id, device.id if device else None, sensor.id,
            "sensor_threshold_high", "high",
            f"Sensor '{sensor.name}' ({payload.sensor_type}) exceeded max threshold: {calibrated} {payload.unit} > {sensor.max_threshold} {payload.unit}. [source: {payload.data_source}]",
        )
        if a:
            created_sensor_alerts.append(a)
            alerts_generated += 1

    if sensor and sensor.min_threshold is not None and calibrated < sensor.min_threshold:
        a = _create_sensor_alert_if_unique(
            db, building_id, device.id if device else None, sensor.id,
            "sensor_threshold_low", "high",
            f"Sensor '{sensor.name}' ({payload.sensor_type}) dropped below min threshold: {calibrated} {payload.unit} < {sensor.min_threshold} {payload.unit}. [source: {payload.data_source}]",
        )
        if a:
            created_sensor_alerts.append(a)
            alerts_generated += 1

    db.commit()
    db.refresh(ev)

    # 8. Publish SSE updates
    event_bus.publish(
        "telemetry_received",
        {
            "id": ev.id,
            "event_id": ev.event_id,
            "device_uid": ev.device_uid,
            "sensor_uid": ev.sensor_uid,
            "sensor_type": ev.sensor_type,
            "value": ev.calibrated_value,
            "unit": ev.unit,
            "data_source": ev.data_source,
            "status": ev.status,
            "timestamp": ev.timestamp.isoformat(),
        },
        building_id=building_id,
    )

    if device:
        event_bus.publish(
            "device_updated",
            {
                "id": device.id,
                "device_uid": device.device_uid,
                "name": device.name,
                "connection_status": device.connection_status,
                "last_seen_at": device.last_seen_at.isoformat() if device.last_seen_at else None,
            },
            building_id=device.building_id,
        )

    for a in created_sensor_alerts:
        event_bus.publish(
            "alert_created",
            {
                "id": a.id,
                "building_id": a.building_id,
                "device_id": a.device_id,
                "sensor_id": a.sensor_id,
                "event_key": a.event_key,
                "alert_type": a.alert_type,
                "severity": a.severity,
                "description": a.description,
                "status": a.status,
                "created_at": a.created_at.isoformat() if a.created_at else now.isoformat(),
            },
            building_id=a.building_id,
        )

    msg = "Telemetry accepted and processed."
    if is_delayed:
        msg = "Telemetry accepted (marked delayed based on measurement timestamp)."

    return TelemetryResult(
        status=event_status,
        event_db_id=ev.id,
        event_id=ev.event_id,
        device_uid=ev.device_uid,
        sensor_uid=ev.sensor_uid,
        sensor_type=ev.sensor_type,
        raw_value=ev.raw_value,
        calibrated_value=ev.calibrated_value,
        unit=ev.unit,
        data_source=ev.data_source,
        message=msg,
        alerts_generated=alerts_generated,
        tank_updated=tank_updated_id,
        reading_updated=reading_updated_id,
    )

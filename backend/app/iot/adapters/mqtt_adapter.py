"""MQTT telemetry adapter and optional background subscriber service.

Topic convention:
    {MQTT_TOPIC_PREFIX}/{device_uid}/{sensor_uid}/telemetry
    Example: jalrakshak/devices/ESP32-MAIN-01/FLOW-01/telemetry

Note: Actual broker connection is only started when MQTT_ENABLED=true, MQTT_BROKER_HOST is set,
and optional package `paho-mqtt` is installed.
"""

import json
import logging
import threading
from typing import Any, Optional
from app.config import settings
from app.iot.adapters import TelemetryAdapter
from app.iot.schemas import TelemetryPayload

logger = logging.getLogger(__name__)


class MqttTelemetryAdapter(TelemetryAdapter):
    """Parses MQTT topic + JSON byte payload into a standardized TelemetryPayload."""

    @property
    def protocol_name(self) -> str:
        return "mqtt"

    def parse_topic(self, topic: str) -> tuple[Optional[str], Optional[str]]:
        prefix = settings.MQTT_TOPIC_PREFIX.strip("/")
        cleaned = topic.strip("/")
        if prefix and cleaned.startswith(prefix + "/"):
            cleaned = cleaned[len(prefix) + 1 :]
        parts = [p for p in cleaned.split("/") if p]
        if len(parts) >= 2:
            return parts[0], parts[1]
        if len(parts) == 1:
            return parts[0], None
        return None, None

    def parse_raw(self, raw_message: Any, **context: Any) -> TelemetryPayload:
        if isinstance(raw_message, (bytes, bytearray)):
            data = json.loads(raw_message.decode("utf-8"))
        elif isinstance(raw_message, str):
            data = json.loads(raw_message)
        elif isinstance(raw_message, dict):
            data = dict(raw_message)
        else:
            raise ValueError("MQTT payload must be valid JSON bytes, string, or dict.")

        topic = context.get("topic", "")
        topic_device, topic_sensor = self.parse_topic(topic) if topic else (None, None)
        if topic_device and "device_id" not in data:
            data["device_id"] = topic_device
        if topic_sensor and "sensor_id" not in data:
            data["sensor_id"] = topic_sensor
        data.setdefault("data_source", "sensor")
        return TelemetryPayload.model_validate(data)


class MqttSubscriberService:
    """Optional background MQTT subscriber that cleanly degrades when unconfigured."""

    def __init__(self) -> None:
        self.adapter = MqttTelemetryAdapter()
        self._client = None
        self._thread: Optional[threading.Thread] = None
        self.connected: bool = False
        self.last_error: Optional[str] = None
        self.library_available: bool = False
        try:
            import paho.mqtt.client  # noqa: F401
            self.library_available = True
        except ImportError:
            self.library_available = False

    def status(self) -> dict[str, Any]:
        return {
            "enabled": settings.MQTT_ENABLED,
            "configured": bool(settings.MQTT_BROKER_HOST),
            "library_installed": self.library_available,
            "connected": self.connected,
            "broker_host": settings.MQTT_BROKER_HOST or None,
            "broker_port": settings.MQTT_BROKER_PORT if settings.MQTT_BROKER_HOST else None,
            "tls_enabled": settings.MQTT_USE_TLS,
            "topic_filter": f"{settings.MQTT_TOPIC_PREFIX}/+/+/telemetry",
            "last_error": self.last_error,
        }

    def start(self) -> None:
        if not settings.MQTT_ENABLED or not settings.MQTT_BROKER_HOST:
            return
        if not self.library_available:
            self.last_error = "paho-mqtt is not installed. Run: pip install paho-mqtt"
            logger.warning("MQTT enabled in config but paho-mqtt is not installed.")
            return

        try:
            import paho.mqtt.client as mqtt
            from app.database import SessionLocal
            from app.iot.pipeline import ingest_telemetry

            client = mqtt.Client(callback_api_version=mqtt.CallbackAPIVersion.VERSION2)
            if settings.MQTT_USERNAME:
                client.username_pw_set(settings.MQTT_USERNAME, settings.MQTT_PASSWORD or None)
            if settings.MQTT_USE_TLS:
                client.tls_set()

            topic_filter = f"{settings.MQTT_TOPIC_PREFIX}/+/+/telemetry"

            def on_connect(c, _userdata, _flags, reason_code, _props=None):
                if reason_code == 0:
                    self.connected = True
                    self.last_error = None
                    c.subscribe(topic_filter)
                    logger.info("MQTT connected and subscribed to %s", topic_filter)
                else:
                    self.connected = False
                    self.last_error = f"Broker connection refused (code={reason_code})"

            def on_disconnect(_c, _userdata, _flags, _reason_code, _props=None):
                self.connected = False

            def on_message(_c, _userdata, msg):
                db = SessionLocal()
                try:
                    payload = self.adapter.parse_raw(msg.payload, topic=msg.topic)
                    ingest_telemetry(db, payload, authenticated_device=None, bypass_device_auth=False)
                except Exception as exc:
                    logger.warning("Failed to process MQTT message on %s: %s", msg.topic, exc)
                finally:
                    db.close()

            client.on_connect = on_connect
            client.on_disconnect = on_disconnect
            client.on_message = on_message
            client.connect_async(settings.MQTT_BROKER_HOST, settings.MQTT_BROKER_PORT, keepalive=60)
            client.loop_start()
            self._client = client
        except Exception as exc:
            self.last_error = str(exc)
            logger.error("Could not start MQTT subscriber: %s", exc)

    def stop(self) -> None:
        if self._client is not None:
            try:
                self._client.loop_stop()
                self._client.disconnect()
            except Exception:
                pass
            self._client = None
            self.connected = False


mqtt_service = MqttSubscriberService()

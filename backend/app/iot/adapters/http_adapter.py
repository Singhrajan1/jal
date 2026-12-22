"""HTTP/REST JSON telemetry adapter supporting standard payloads and common microcontroller aliases."""

from typing import Any
from app.iot.adapters import TelemetryAdapter
from app.iot.schemas import GeoCoordinates, TelemetryPayload


class HttpTelemetryAdapter(TelemetryAdapter):
    """Normalizes JSON payloads posted by ESP32, ESP8266, Arduino bridges, Raspberry Pi, or web clients."""

    @property
    def protocol_name(self) -> str:
        return "http"

    def parse_raw(self, raw_message: Any, **context: Any) -> TelemetryPayload:
        if isinstance(raw_message, TelemetryPayload):
            return raw_message
        if not isinstance(raw_message, dict):
            raise ValueError("HTTP telemetry payload must be a JSON object.")

        data = dict(raw_message)

        # Support intuitive field aliases without tightly coupling to one firmware format
        if "device_id" not in data and "device_uid" in data:
            data["device_id"] = data.pop("device_uid")
        if "sensor_id" not in data and "sensor_uid" in data:
            data["sensor_id"] = data.pop("sensor_uid")
        if "value" not in data and "measurement_value" in data:
            data["value"] = data.pop("measurement_value")
        if "unit" not in data and "measurement_unit" in data:
            data["unit"] = data.pop("measurement_unit")

        if "coordinates" not in data and "lat" in data and "lng" in data:
            data["coordinates"] = GeoCoordinates(latitude=data.pop("lat"), longitude=data.pop("lng"))

        if context.get("default_device_uid") and "device_id" not in data:
            data["device_id"] = context["default_device_uid"]

        return TelemetryPayload.model_validate(data)

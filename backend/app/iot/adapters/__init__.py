"""Abstract adapter interface so new hardware protocols can plug into JalRakshak cleanly."""

from abc import ABC, abstractmethod
from typing import Any
from app.iot.schemas import TelemetryPayload


class TelemetryAdapter(ABC):
    """Protocol adapter converting raw device messages into standardized TelemetryPayload."""

    @property
    @abstractmethod
    def protocol_name(self) -> str:
        """Short identifier such as 'http', 'mqtt', 'serial', or 'lorawan'."""

    @abstractmethod
    def parse_raw(self, raw_message: Any, **context: Any) -> TelemetryPayload:
        """Validate and normalize a raw incoming message into TelemetryPayload."""

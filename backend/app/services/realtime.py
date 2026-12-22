"""Thread-safe Server-Sent Events (SSE) broadcaster for real-time JalRakshak updates."""

import asyncio
import json
import threading
from datetime import date, datetime, timezone
from typing import Any, Optional


def _json_default(obj: Any):
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    return str(obj)


class RealtimeEventBus:
    """In-memory pub/sub bus delivering live updates from sync/async routes to SSE clients."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subscribers: list[tuple[asyncio.AbstractEventLoop, asyncio.Queue, Optional[int], str]] = []

    def subscribe(
        self,
        loop: asyncio.AbstractEventLoop,
        user_id: Optional[int],
        role: str,
    ) -> asyncio.Queue:
        queue: asyncio.Queue = asyncio.Queue(maxsize=200)
        with self._lock:
            self._subscribers.append((loop, queue, user_id, role))
        return queue

    def unsubscribe(self, queue: asyncio.Queue) -> None:
        with self._lock:
            self._subscribers = [s for s in self._subscribers if s[1] is not queue]

    def subscriber_count(self) -> int:
        with self._lock:
            return len(self._subscribers)

    def publish(
        self,
        event_type: str,
        payload: dict[str, Any],
        building_id: Optional[int] = None,
    ) -> None:
        """Broadcast an event to all connected SSE clients (safe to call from sync FastAPI routes)."""
        envelope = {
            "type": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "building_id": building_id,
            "data": payload,
        }
        serialized = json.dumps(envelope, default=_json_default)
        sse_frame = f"event: {event_type}\ndata: {serialized}\n\n"

        with self._lock:
            targets = list(self._subscribers)

        for loop, queue, _uid, _role in targets:
            if loop.is_closed():
                continue

            def _put(q=queue, msg=sse_frame):
                try:
                    q.put_nowait(msg)
                except asyncio.QueueFull:
                    # Drop oldest event to keep client connected with freshest state
                    try:
                        q.get_nowait()
                        q.put_nowait(msg)
                    except (asyncio.QueueEmpty, asyncio.QueueFull):
                        pass

            try:
                loop.call_soon_threadsafe(_put)
            except RuntimeError:
                pass


event_bus = RealtimeEventBus()

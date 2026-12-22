"""Server-Sent Events (SSE) endpoint for real-time dashboard, tank, alert, and telemetry updates."""

import asyncio
import json
from typing import Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from app.auth import decode_access_token
from app.database import get_db
from app.models import User
from app.services.realtime import event_bus

router = APIRouter(prefix="/api/events", tags=["Real-Time Events"])


@router.get("/stream")
async def stream_events(
    request: Request,
    token: Optional[str] = Query(None, description="JWT token (required for browser EventSource)"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: Session = Depends(get_db),
):
    raw_token = token
    if not raw_token and authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token required for real-time event stream.",
        )

    payload = decode_access_token(raw_token)
    if not payload or "sub" not in payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token.")
    user = db.query(User).filter(User.id == int(payload["sub"])).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive.")

    loop = asyncio.get_running_loop()
    queue = event_bus.subscribe(loop, user_id=user.id, role=user.role)

    async def generator():
        try:
            welcome = json.dumps({"type": "connected", "user_id": user.id, "role": user.role})
            yield f"event: connected\ndata: {welcome}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield msg
                except asyncio.TimeoutError:
                    yield ": heartbeat\n\n"
        finally:
            event_bus.unsubscribe(queue)

    return StreamingResponse(
        generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )

from typing import Literal, Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import get_current_user
from app.models import User
from app.services.assistant import (
    answer_user_question,
    build_authorized_context,
    generate_data_insights,
    get_active_ai_provider,
)

router = APIRouter(prefix="/api/assistant", tags=["AI Assistant"])


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=2000)


class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    language: Literal["en", "hi"] = "en"
    history: Optional[list[ChatTurn]] = None


@router.get("/status")
def assistant_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return safe AI availability info without exposing any API keys or secrets."""
    provider = get_active_ai_provider()
    ctx = build_authorized_context(db, current_user)
    return {
        "mode": provider,
        "external_ai_configured": provider in ("gemini", "openai"),
        "supported_languages": ["en", "hi"],
        "data_source": ctx["data_source"],
        "has_demo_data": ctx["has_demo_data"],
        "building_count": ctx["summary"]["building_count"],
    }


@router.get("/insights")
def assistant_insights(
    lang: Literal["en", "hi"] = Query("en"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return grounded, RBAC-scoped suggestions explaining why each suggestion was generated."""
    ctx = build_authorized_context(db, current_user)
    return generate_data_insights(ctx, lang=lang)


@router.post("/chat")
def assistant_chat(
    payload: AssistantChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Answer user questions in simple English or Hindi grounded in authorized database data."""
    history_dicts = [{"role": h.role, "content": h.content} for h in (payload.history or [])]
    return answer_user_question(
        db=db,
        current_user=current_user,
        question=payload.message.strip(),
        language=payload.language,
        history=history_dicts,
    )

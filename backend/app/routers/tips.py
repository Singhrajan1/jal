from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import get_current_user, require_admin
from app.models import User, WaterSavingTip
from app.schemas import TipCreate, TipOut, TipUpdate

router = APIRouter(prefix="/api/tips", tags=["Water Saving Tips"])


@router.get("", response_model=list[TipOut])
def list_tips(
    category: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = db.query(WaterSavingTip)
    if category:
        q = q.filter(WaterSavingTip.category == category)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter((WaterSavingTip.title.ilike(term)) | (WaterSavingTip.description.ilike(term)))
    return q.order_by(WaterSavingTip.id.asc()).all()


@router.get("/featured", response_model=Optional[TipOut])
def get_featured_tip(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    tips = db.query(WaterSavingTip).order_by(WaterSavingTip.id.asc()).all()
    if not tips:
        return None
    # Deterministic daily rotation using day-of-year modulo tip count (no AI)
    day_index = date.today().toordinal() % len(tips)
    return tips[day_index]


@router.post("", response_model=TipOut, status_code=status.HTTP_201_CREATED)
def create_tip(
    payload: TipCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    tip = WaterSavingTip(
        title=payload.title.strip(),
        description=payload.description.strip(),
        category=payload.category,
    )
    db.add(tip)
    db.commit()
    db.refresh(tip)
    return tip


@router.put("/{tip_id}", response_model=TipOut)
def update_tip(
    tip_id: int,
    payload: TipUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    tip = db.query(WaterSavingTip).filter(WaterSavingTip.id == tip_id).first()
    if not tip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tip not found.")
    for key, val in payload.model_dump(exclude_unset=True).items():
        setattr(tip, key, val.strip() if isinstance(val, str) else val)
    db.commit()
    db.refresh(tip)
    return tip


@router.delete("/{tip_id}", status_code=status.HTTP_200_OK)
def delete_tip(
    tip_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    tip = db.query(WaterSavingTip).filter(WaterSavingTip.id == tip_id).first()
    if not tip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tip not found.")
    db.delete(tip)
    db.commit()
    return {"message": "Water-saving tip deleted successfully."}

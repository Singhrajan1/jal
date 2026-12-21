from datetime import date
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import assert_building_access, get_authorized_building_ids, get_current_user
from app.models import Building, ConservationScore, User
from app.services.conservation import FORMULA_DOCUMENTATION, categorize_score, compute_building_conservation

router = APIRouter(prefix="/api/conservation", tags=["Conservation Score"])


@router.get("/scores")
def get_all_conservation_scores(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    q = db.query(Building)
    if auth_ids is not None:
        if not auth_ids:
            return {
                "overall_score": None,
                "overall_category": "Insufficient Data",
                "formula": FORMULA_DOCUMENTATION,
                "buildings": [],
            }
        q = q.filter(Building.id.in_(auth_ids))

    buildings = q.order_by(Building.name.asc()).all()
    results = []
    valid_scores = []
    today_dt = date.today()
    for b in buildings:
        res = compute_building_conservation(db, b, reference_date=today_dt, persist=True)
        results.append(res)
        if res["score_breakdown"].get("has_sufficient_data"):
            valid_scores.append(res["score"])
    db.commit()

    overall_score = round(sum(valid_scores) / len(valid_scores), 1) if valid_scores else None
    overall_category = categorize_score(overall_score or 0.0, has_data=overall_score is not None)

    return {
        "overall_score": overall_score,
        "overall_category": overall_category,
        "formula": FORMULA_DOCUMENTATION,
        "buildings": results,
    }


@router.get("/scores/{building_id}")
def get_building_conservation_score(
    building_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    building = assert_building_access(db, current_user, building_id)
    current = compute_building_conservation(db, building, reference_date=date.today(), persist=True)
    db.commit()

    history_rows = (
        db.query(ConservationScore)
        .filter(ConservationScore.building_id == building.id)
        .order_by(ConservationScore.calculation_date.asc())
        .limit(30)
        .all()
    )
    history = [
        {"date": h.calculation_date.isoformat(), "score": h.score}
        for h in history_rows
    ]

    return {
        "current": current,
        "history": history,
    }

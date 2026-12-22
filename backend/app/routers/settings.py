from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.dependencies import get_current_user, require_admin
from app.models import ApplicationSetting, User
from app.schemas import SettingsUpdate

router = APIRouter(prefix="/api/settings", tags=["Settings"])

ALLOWED_SETTINGS = {
    "sudden_increase_threshold_pct",
    "possible_leakage_consecutive_days",
    "missing_reading_days",
    "high_usage_multiplier",
    "preferred_unit",
    "organization_name",
    "auto_evaluate_alerts",
    "default_pipeline_loss_pct",
    "default_pipeline_loss_tolerance_l",
}


@router.get("")
def get_settings(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = db.query(ApplicationSetting).all()
    return {r.setting_key: r.setting_value for r in rows}


@router.put("")
def update_settings(
    payload: SettingsUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    for key, value in payload.settings.items():
        if key not in ALLOWED_SETTINGS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unknown setting key: {key}",
            )
        val_str = str(value).strip()
        if key in ("sudden_increase_threshold_pct", "high_usage_multiplier", "default_pipeline_loss_pct"):
            try:
                num = float(val_str)
                if num <= 0:
                    raise ValueError()
            except ValueError:
                raise HTTPException(status_code=400, detail=f"{key} must be a positive number.")
        elif key == "default_pipeline_loss_tolerance_l":
            try:
                num = float(val_str)
                if num < 0:
                    raise ValueError()
            except ValueError:
                raise HTTPException(status_code=400, detail=f"{key} must be a non-negative number.")
        elif key in ("possible_leakage_consecutive_days", "missing_reading_days"):
            try:
                num = int(float(val_str))
                if num < 1:
                    raise ValueError()
                val_str = str(num)
            except ValueError:
                raise HTTPException(status_code=400, detail=f"{key} must be a positive integer.")
        elif key == "preferred_unit" and val_str not in ("L", "kL"):
            raise HTTPException(status_code=400, detail="preferred_unit must be 'L' or 'kL'.")
        elif key == "auto_evaluate_alerts":
            lowered = val_str.lower()
            if lowered not in ("true", "false"):
                raise HTTPException(status_code=400, detail="auto_evaluate_alerts must be 'true' or 'false'.")
            val_str = lowered

        existing = db.query(ApplicationSetting).filter(ApplicationSetting.setting_key == key).first()
        if existing:
            existing.setting_value = val_str
        else:
            db.add(ApplicationSetting(setting_key=key, setting_value=val_str))

    db.commit()
    rows = db.query(ApplicationSetting).all()
    return {r.setting_key: r.setting_value for r in rows}

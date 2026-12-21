from datetime import date
from typing import Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.models import User, WaterMeter, WaterReading


def unit_multiplier(unit: str) -> float:
    """Return multiplier to convert meter reading units into Litres (L)."""
    return 1000.0 if unit == "kL" else 1.0


def recalculate_meter_consumptions(db: Session, meter: WaterMeter) -> None:
    """Recalculate canonical consumption (in Litres) chronologically for all readings of a meter."""
    readings = (
        db.query(WaterReading)
        .filter(WaterReading.meter_id == meter.id)
        .order_by(WaterReading.reading_date.asc(), WaterReading.id.asc())
        .all()
    )
    mult = unit_multiplier(meter.unit)

    if meter.meter_type == "Direct":
        for r in readings:
            r.consumption = round(r.reading_value * mult, 2)
    else:
        prev_value: Optional[float] = None
        for idx, r in enumerate(readings):
            if idx == 0:
                r.consumption = round(r.reading_value * mult, 2) if r.is_reset else 0.0
            elif r.is_reset:
                r.consumption = round(r.reading_value * mult, 2)
            else:
                delta = r.reading_value - (prev_value if prev_value is not None else r.reading_value)
                r.consumption = round(max(0.0, delta) * mult, 2)
            prev_value = r.reading_value

    db.flush()


def validate_reading_sequence(
    db: Session,
    meter: WaterMeter,
    reading_date: date,
    reading_value: float,
    is_reset: bool,
    user: User,
    exclude_reading_id: Optional[int] = None,
) -> None:
    """Validate duplicate date and cumulative monotonicity rules."""
    dup_q = db.query(WaterReading).filter(
        WaterReading.meter_id == meter.id,
        WaterReading.reading_date == reading_date,
    )
    if exclude_reading_id is not None:
        dup_q = dup_q.filter(WaterReading.id != exclude_reading_id)
    if dup_q.first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"A reading for meter {meter.meter_number} on {reading_date.isoformat()} already exists.",
        )

    if is_reset and user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can record or mark a cumulative meter reset.",
        )

    if meter.meter_type != "Cumulative":
        return

    prev_q = db.query(WaterReading).filter(
        WaterReading.meter_id == meter.id,
        WaterReading.reading_date < reading_date,
    )
    if exclude_reading_id is not None:
        prev_q = prev_q.filter(WaterReading.id != exclude_reading_id)
    prev_reading = prev_q.order_by(WaterReading.reading_date.desc(), WaterReading.id.desc()).first()

    if prev_reading and reading_value < prev_reading.reading_value and not is_reset:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Reading value ({reading_value} {meter.unit}) cannot be lower than the previous reading "
                f"({prev_reading.reading_value} {meter.unit} on {prev_reading.reading_date.isoformat()}) "
                f"unless an administrator marks a meter reset."
            ),
        )

    next_q = db.query(WaterReading).filter(
        WaterReading.meter_id == meter.id,
        WaterReading.reading_date > reading_date,
    )
    if exclude_reading_id is not None:
        next_q = next_q.filter(WaterReading.id != exclude_reading_id)
    next_reading = next_q.order_by(WaterReading.reading_date.asc(), WaterReading.id.asc()).first()

    if next_reading and not next_reading.is_reset and reading_value > next_reading.reading_value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Reading value ({reading_value} {meter.unit}) cannot exceed the subsequent reading "
                f"({next_reading.reading_value} {meter.unit} on {next_reading.reading_date.isoformat()})."
            ),
        )

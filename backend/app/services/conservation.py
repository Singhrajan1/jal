import json
from datetime import date, timedelta
from typing import Any, Optional
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models import Alert, Building, ConservationScore, WaterMeter, WaterReading

FORMULA_DOCUMENTATION = (
    "Rule-Based Conservation Score (0-100): "
    "1) Limit Compliance (40 pts): 40 pts if avg daily usage <= 80% of building daily limit; "
    "30-40 pts between 80%-100%; decreases linearly above 100% down to 0 at 160%. "
    "2) Usage Reduction Trend (25 pts): Compares recent 7-day avg vs prior 7-day avg; "
    "up to 25 pts for >=10% reduction, 18 pts for stable usage, drops to 0 at +25% increase (15 pts neutral if no prior window). "
    "3) Timely Meter Readings (20 pts): Ratio of days with recorded readings over the last 14 days across active meters * 20. "
    "4) Alert Hygiene (15 pts): Starts at 15 pts; deducts 5 pts per unresolved high-usage/spike/leakage alert "
    "and 2 pts per unresolved missing-reading alert."
)


def categorize_score(score: float, has_data: bool = True) -> str:
    if not has_data:
        return "Insufficient Data"
    if score >= 85:
        return "Water Champion"
    if score >= 70:
        return "Good Conservation"
    if score >= 50:
        return "Needs Attention"
    return "Critical Wastage Risk"


def compute_building_conservation(
    db: Session,
    building: Building,
    reference_date: Optional[date] = None,
    persist: bool = True,
) -> dict[str, Any]:
    """Compute transparent rule-based conservation score (0-100) for a building."""
    ref_date = reference_date or date.today()
    meters = db.query(WaterMeter).filter(WaterMeter.building_id == building.id).all()
    meter_ids = [m.id for m in meters]

    window_30_start = ref_date - timedelta(days=29)
    recent_7_start = ref_date - timedelta(days=6)
    prior_7_start = ref_date - timedelta(days=13)
    prior_7_end = ref_date - timedelta(days=7)
    timely_start = ref_date - timedelta(days=13)

    if not meter_ids:
        breakdown = {
            "has_sufficient_data": False,
            "formula": FORMULA_DOCUMENTATION,
            "limit_compliance": {"points": 0.0, "max_points": 40.0, "detail": "No water meters registered."},
            "usage_reduction": {"points": 0.0, "max_points": 25.0, "detail": "No water meters registered."},
            "timely_readings": {"points": 0.0, "max_points": 20.0, "detail": "No water meters registered."},
            "alert_hygiene": {"points": 0.0, "max_points": 15.0, "detail": "No water meters registered."},
        }
        return {
            "id": 0,
            "building_id": building.id,
            "building_name": building.name,
            "score": 0.0,
            "category": "Insufficient Data",
            "score_breakdown": breakdown,
            "suggestions": [
                "Register at least one water meter and record daily readings to calculate an accurate conservation score."
            ],
            "calculation_date": ref_date,
        }

    # Fetch daily totals for last 30 days
    daily_rows = (
        db.query(
            WaterReading.reading_date,
            func.sum(WaterReading.consumption).label("total_consumption"),
        )
        .filter(
            WaterReading.meter_id.in_(meter_ids),
            WaterReading.reading_date >= window_30_start,
            WaterReading.reading_date <= ref_date,
        )
        .group_by(WaterReading.reading_date)
        .order_by(WaterReading.reading_date.asc())
        .all()
    )

    total_readings_count = (
        db.query(func.count(WaterReading.id))
        .filter(
            WaterReading.meter_id.in_(meter_ids),
            WaterReading.reading_date >= window_30_start,
            WaterReading.reading_date <= ref_date,
        )
        .scalar()
        or 0
    )

    consuming_days = [(r.reading_date, float(r.total_consumption or 0.0)) for r in daily_rows if (r.total_consumption or 0.0) > 0]
    if total_readings_count == 0 or len(consuming_days) == 0:
        breakdown = {
            "has_sufficient_data": False,
            "formula": FORMULA_DOCUMENTATION,
            "limit_compliance": {"points": 0.0, "max_points": 40.0, "detail": "Insufficient consumption readings in the last 30 days."},
            "usage_reduction": {"points": 0.0, "max_points": 25.0, "detail": "Insufficient consumption readings."},
            "timely_readings": {"points": 0.0, "max_points": 20.0, "detail": f"{total_readings_count} reading(s) logged in last 30 days."},
            "alert_hygiene": {"points": 0.0, "max_points": 15.0, "detail": "Awaiting consumption baseline."},
        }
        return {
            "id": 0,
            "building_id": building.id,
            "building_name": building.name,
            "score": 0.0,
            "category": "Insufficient Data",
            "score_breakdown": breakdown,
            "suggestions": [
                "Log at least 2 daily readings with non-zero consumption so JalRakshak can compute your conservation score."
            ],
            "calculation_date": ref_date,
        }

    # 1. Limit Compliance (40 pts)
    recent_14 = [val for dt, val in consuming_days if dt >= timely_start]
    eval_sample = recent_14 if recent_14 else [val for _, val in consuming_days]
    avg_daily = sum(eval_sample) / len(eval_sample)
    limit = max(1.0, float(building.daily_usage_limit))
    ratio = avg_daily / limit
    if ratio <= 0.80:
        limit_pts = 40.0
    elif ratio <= 1.00:
        limit_pts = 30.0 + ((1.00 - ratio) / 0.20) * 10.0
    else:
        limit_pts = max(0.0, 30.0 - (ratio - 1.00) * 50.0)
    limit_pts = round(limit_pts, 2)

    # 2. Period-over-Period Reduction (25 pts)
    recent_7_vals = [val for dt, val in consuming_days if dt >= recent_7_start]
    prior_7_vals = [val for dt, val in consuming_days if prior_7_start <= dt <= prior_7_end]
    if recent_7_vals and prior_7_vals:
        recent_avg = sum(recent_7_vals) / len(recent_7_vals)
        prior_avg = sum(prior_7_vals) / len(prior_7_vals)
        if prior_avg > 0:
            change_pct = ((recent_avg - prior_avg) / prior_avg) * 100.0
            if change_pct <= -10.0:
                reduction_pts = 25.0
            elif change_pct <= 0.0:
                reduction_pts = 18.0 + (-change_pct / 10.0) * 7.0
            elif change_pct <= 25.0:
                reduction_pts = 18.0 - (change_pct / 25.0) * 18.0
            else:
                reduction_pts = 0.0
            reduction_detail = f"Recent 7d avg {recent_avg:,.0f} L/day vs prior 7d {prior_avg:,.0f} L/day ({change_pct:+.1f}%)."
        else:
            reduction_pts = 15.0
            reduction_detail = "Prior period baseline was 0 L; neutral 15 pts assigned."
    else:
        reduction_pts = 15.0
        reduction_detail = "Prior 7-day comparison window incomplete; neutral 15 pts assigned."
    reduction_pts = round(reduction_pts, 2)

    # 3. Timely Meter Readings (20 pts)
    active_meters = [m for m in meters if m.status == "Active"]
    if active_meters:
        coverages = []
        for m in active_meters:
            days_logged = (
                db.query(func.count(func.distinct(WaterReading.reading_date)))
                .filter(
                    WaterReading.meter_id == m.id,
                    WaterReading.reading_date >= timely_start,
                    WaterReading.reading_date <= ref_date,
                )
                .scalar()
                or 0
            )
            coverages.append(min(1.0, days_logged / 14.0))
        avg_coverage = sum(coverages) / len(coverages)
        timely_pts = round(avg_coverage * 20.0, 2)
        timely_detail = f"{avg_coverage * 100:.0f}% 14-day reading coverage across {len(active_meters)} active meter(s)."
    else:
        timely_pts = 0.0
        timely_detail = "No active meters in this building."

    # 4. Alert Hygiene (15 pts)
    unresolved_alerts = (
        db.query(Alert)
        .filter(
            Alert.building_id == building.id,
            Alert.status.in_(["New", "Acknowledged"]),
        )
        .all()
    )
    penalty = 0.0
    high_alert_count = 0
    missing_alert_count = 0
    for a in unresolved_alerts:
        if a.alert_type in ("high_usage", "sudden_increase", "possible_leakage"):
            penalty += 5.0
            high_alert_count += 1
        else:
            penalty += 2.0
            missing_alert_count += 1
    alert_pts = round(max(0.0, 15.0 - penalty), 2)
    alert_detail = f"{high_alert_count} unresolved consumption/leak alert(s), {missing_alert_count} missing-reading alert(s)."

    total_score = round(min(100.0, max(0.0, limit_pts + reduction_pts + timely_pts + alert_pts)), 1)
    category = categorize_score(total_score, has_data=True)

    suggestions: list[str] = []
    if ratio > 1.0:
        suggestions.append(
            f"Average daily usage ({avg_daily:,.0f} L) exceeds your {limit:,.0f} L limit. Audit peak-hour usage and install low-flow aerators."
        )
    elif ratio > 0.85:
        suggestions.append(
            "Daily consumption is nearing the configured building limit. Schedule routine valve and tap inspections."
        )
    if reduction_pts < 18.0:
        suggestions.append(
            "Recent 7-day usage increased compared to the previous week. Review recent meter logs for abnormal spikes."
        )
    if timely_pts < 16.0:
        suggestions.append(
            "Improve daily meter reading consistency across all active meters to catch anomalies earlier."
        )
    if unresolved_alerts:
        suggestions.append(
            f"Investigate and resolve {len(unresolved_alerts)} active alert(s) to improve your building's conservation standing."
        )
    if not suggestions:
        suggestions.append(
            "Excellent water stewardship! Maintain regular meter logging and periodic plumbing preventive checks."
        )

    breakdown = {
        "has_sufficient_data": True,
        "formula": FORMULA_DOCUMENTATION,
        "avg_daily_consumption_litres": round(avg_daily, 2),
        "daily_usage_limit_litres": round(limit, 2),
        "limit_compliance": {
            "points": limit_pts,
            "max_points": 40.0,
            "detail": f"Avg {avg_daily:,.0f} L/day vs {limit:,.0f} L limit ({ratio * 100:.1f}% of limit).",
        },
        "usage_reduction": {
            "points": reduction_pts,
            "max_points": 25.0,
            "detail": reduction_detail,
        },
        "timely_readings": {
            "points": timely_pts,
            "max_points": 20.0,
            "detail": timely_detail,
        },
        "alert_hygiene": {
            "points": alert_pts,
            "max_points": 15.0,
            "detail": alert_detail,
        },
    }

    score_id = 0
    if persist:
        existing = (
            db.query(ConservationScore)
            .filter(
                ConservationScore.building_id == building.id,
                ConservationScore.calculation_date == ref_date,
            )
            .first()
        )
        if existing:
            existing.score = total_score
            existing.score_breakdown = json.dumps(breakdown)
            db.flush()
            score_id = existing.id
        else:
            record = ConservationScore(
                building_id=building.id,
                score=total_score,
                score_breakdown=json.dumps(breakdown),
                calculation_date=ref_date,
            )
            db.add(record)
            db.flush()
            score_id = record.id

    return {
        "id": score_id,
        "building_id": building.id,
        "building_name": building.name,
        "score": total_score,
        "category": category,
        "score_breakdown": breakdown,
        "suggestions": suggestions,
        "calculation_date": ref_date,
    }

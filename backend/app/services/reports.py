import csv
import io
from datetime import date, timedelta
from typing import Any, Optional
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models import Alert, Building, WaterMeter, WaterReading


def _base_readings_query(
    db: Session,
    authorized_building_ids: Optional[list[int]],
    building_id: Optional[int],
    start_date: Optional[date],
    end_date: Optional[date],
):
    q = (
        db.query(WaterReading, WaterMeter, Building)
        .join(WaterMeter, WaterReading.meter_id == WaterMeter.id)
        .join(Building, WaterMeter.building_id == Building.id)
    )
    if authorized_building_ids is not None:
        if not authorized_building_ids:
            return None
        q = q.filter(Building.id.in_(authorized_building_ids))
    if building_id is not None:
        q = q.filter(Building.id == building_id)
    if start_date is not None:
        q = q.filter(WaterReading.reading_date >= start_date)
    if end_date is not None:
        q = q.filter(WaterReading.reading_date <= end_date)
    return q


def build_daily_report(
    db: Session,
    authorized_building_ids: Optional[list[int]],
    building_id: Optional[int] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> dict[str, Any]:
    end_dt = end_date or date.today()
    start_dt = start_date or (end_dt - timedelta(days=29))

    q = _base_readings_query(db, authorized_building_ids, building_id, start_dt, end_dt)
    if q is None:
        return {"start_date": start_dt, "end_date": end_dt, "total_consumption": 0.0, "daily_series": [], "building_summary": [], "meter_summary": []}

    rows = q.all()
    daily_map: dict[date, float] = {}
    building_map: dict[int, dict[str, Any]] = {}
    meter_map: dict[int, dict[str, Any]] = {}

    for reading, meter, building in rows:
        c = float(reading.consumption or 0.0)
        daily_map[reading.reading_date] = daily_map.get(reading.reading_date, 0.0) + c

        if building.id not in building_map:
            building_map[building.id] = {
                "building_id": building.id,
                "building_name": building.name,
                "building_type": building.building_type,
                "daily_limit": building.daily_usage_limit,
                "total_consumption": 0.0,
                "reading_count": 0,
            }
        building_map[building.id]["total_consumption"] += c
        building_map[building.id]["reading_count"] += 1

        if meter.id not in meter_map:
            meter_map[meter.id] = {
                "meter_id": meter.id,
                "meter_number": meter.meter_number,
                "meter_name": meter.meter_name,
                "building_name": building.name,
                "meter_type": meter.meter_type,
                "unit": meter.unit,
                "total_consumption": 0.0,
                "reading_count": 0,
            }
        meter_map[meter.id]["total_consumption"] += c
        meter_map[meter.id]["reading_count"] += 1

    daily_series = [
        {"date": dt.isoformat(), "consumption": round(val, 2)}
        for dt, val in sorted(daily_map.items(), key=lambda x: x[0])
    ]
    building_summary = sorted(
        [{**v, "total_consumption": round(v["total_consumption"], 2)} for v in building_map.values()],
        key=lambda x: x["total_consumption"],
        reverse=True,
    )
    meter_summary = sorted(
        [{**v, "total_consumption": round(v["total_consumption"], 2)} for v in meter_map.values()],
        key=lambda x: x["total_consumption"],
        reverse=True,
    )
    total_consumption = round(sum(daily_map.values()), 2)

    return {
        "start_date": start_dt,
        "end_date": end_dt,
        "total_consumption": total_consumption,
        "daily_series": daily_series,
        "building_summary": building_summary,
        "meter_summary": meter_summary,
    }


def build_weekly_report(
    db: Session,
    authorized_building_ids: Optional[list[int]],
    building_id: Optional[int] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> dict[str, Any]:
    end_dt = end_date or date.today()
    start_dt = start_date or (end_dt - timedelta(days=83))
    daily = build_daily_report(db, authorized_building_ids, building_id, start_dt, end_dt)

    weekly_map: dict[str, float] = {}
    for item in daily["daily_series"]:
        dt = date.fromisoformat(item["date"])
        iso_year, iso_week, _ = dt.isocalendar()
        week_start = dt - timedelta(days=dt.weekday())
        key = f"{iso_year}-W{iso_week:02d} ({week_start.isoformat()})"
        weekly_map[key] = weekly_map.get(key, 0.0) + item["consumption"]

    weekly_series = [{"period": k, "consumption": round(v, 2)} for k, v in sorted(weekly_map.items())]
    return {
        "start_date": start_dt,
        "end_date": end_dt,
        "total_consumption": daily["total_consumption"],
        "weekly_series": weekly_series,
        "building_summary": daily["building_summary"],
    }


def build_monthly_report(
    db: Session,
    authorized_building_ids: Optional[list[int]],
    building_id: Optional[int] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> dict[str, Any]:
    end_dt = end_date or date.today()
    start_dt = start_date or (end_dt - timedelta(days=364))
    daily = build_daily_report(db, authorized_building_ids, building_id, start_dt, end_dt)

    monthly_map: dict[str, float] = {}
    for item in daily["daily_series"]:
        ym = item["date"][:7]
        monthly_map[ym] = monthly_map.get(ym, 0.0) + item["consumption"]

    monthly_series = [{"period": k, "consumption": round(v, 2)} for k, v in sorted(monthly_map.items())]
    return {
        "start_date": start_dt,
        "end_date": end_dt,
        "total_consumption": daily["total_consumption"],
        "monthly_series": monthly_series,
        "building_summary": daily["building_summary"],
    }


def export_report_csv(
    db: Session,
    authorized_building_ids: Optional[list[int]],
    building_id: Optional[int] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> str:
    q = _base_readings_query(db, authorized_building_ids, building_id, start_date, end_date)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Reading Date",
        "Building Name",
        "Building Type",
        "Meter Number",
        "Meter Name",
        "Meter Type",
        "Meter Unit",
        "Reading Value",
        "Consumption (Litres)",
        "Daily Limit (Litres)",
        "Remarks",
    ])
    if q is not None:
        rows = q.order_by(WaterReading.reading_date.desc(), Building.name.asc()).all()
        for reading, meter, building in rows:
            writer.writerow([
                reading.reading_date.isoformat(),
                building.name,
                building.building_type,
                meter.meter_number,
                meter.meter_name,
                meter.meter_type,
                meter.unit,
                reading.reading_value,
                round(reading.consumption, 2),
                building.daily_usage_limit,
                reading.remarks or "",
            ])
    return output.getvalue()

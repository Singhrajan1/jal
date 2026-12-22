import csv
import io
from datetime import date, datetime
from typing import Any
from openpyxl import load_workbook
from sqlalchemy.orm import Session
from app.models import Building, User, WaterMeter, WaterReading
from app.services.alerts import (
    evaluate_building_alerts,
    get_alert_settings,
    is_auto_evaluate_alerts_enabled,
)
from app.services.readings import recalculate_meter_consumptions

REQUIRED_COLUMNS = {"meter_number", "reading_date", "reading_value"}


def _parse_date(val: Any) -> date:
    if isinstance(val, datetime):
        return val.date()
    if isinstance(val, date):
        return val
    s = str(val or "").strip()
    if not s:
        raise ValueError("Missing reading_date")
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Invalid date format '{s}' (expected YYYY-MM-DD)")


def _parse_bool(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    s = str(val or "").strip().lower()
    if s in ("", "0", "false", "no", "n"):
        return False
    if s in ("1", "true", "yes", "y"):
        return True
    raise ValueError(f"Invalid boolean value '{val}' for is_reset")


def parse_readings_file(filename: str, content: bytes) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Parse CSV or XLSX file into (rows_with_index, fatal_header_errors)."""
    lower = filename.lower()
    rows: list[dict[str, Any]] = []

    if lower.endswith(".csv"):
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = content.decode("latin-1")
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            return [], [{"row": 1, "meter_number": None, "reading_date": None, "error": "CSV file has no header row."}]
        normalized_headers = {h.strip().lower(): h for h in reader.fieldnames if h}
        missing = REQUIRED_COLUMNS - set(normalized_headers.keys())
        if missing:
            return [], [{
                "row": 1,
                "meter_number": None,
                "reading_date": None,
                "error": f"Missing required columns: {', '.join(sorted(missing))}",
            }]
        for idx, raw in enumerate(reader, start=2):
            row = {k.strip().lower(): v for k, v in raw.items() if k is not None}
            row["_row_num"] = idx
            rows.append(row)
        return rows, []

    if lower.endswith(".xlsx"):
        try:
            wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        except Exception as exc:
            return [], [{"row": 1, "meter_number": None, "reading_date": None, "error": f"Invalid Excel workbook: {exc}"}]
        ws = wb.active
        all_rows = list(ws.iter_rows(values_only=True))
        if not all_rows:
            return [], [{"row": 1, "meter_number": None, "reading_date": None, "error": "Excel sheet is empty."}]
        headers = [str(c).strip().lower() if c is not None else "" for c in all_rows[0]]
        missing = REQUIRED_COLUMNS - set(headers)
        if missing:
            return [], [{
                "row": 1,
                "meter_number": None,
                "reading_date": None,
                "error": f"Missing required columns: {', '.join(sorted(missing))}",
            }]
        for idx, values in enumerate(all_rows[1:], start=2):
            if all(v is None or str(v).strip() == "" for v in values):
                continue
            row = {headers[i]: values[i] if i < len(values) else None for i in range(len(headers)) if headers[i]}
            row["_row_num"] = idx
            rows.append(row)
        return rows, []

    return [], [{"row": 1, "meter_number": None, "reading_date": None, "error": "Unsupported file type. Upload a .csv or .xlsx file."}]


def import_readings_records(db: Session, filename: str, content: bytes, current_user: User) -> dict[str, Any]:
    parsed_rows, header_errors = parse_readings_file(filename, content)
    if header_errors:
        return {
            "total_rows": 0,
            "imported_count": 0,
            "failed_count": len(header_errors),
            "errors": header_errors,
            "alerts_generated": 0,
        }

    meters_by_num = {m.meter_number.strip().upper(): m for m in db.query(WaterMeter).all()}
    existing_pairs = set(db.query(WaterReading.meter_id, WaterReading.reading_date).all())

    errors: list[dict[str, Any]] = []
    valid_candidates: list[dict[str, Any]] = []
    seen_in_file: set[tuple[int, date]] = set()

    for row in parsed_rows:
        row_num = row["_row_num"]
        raw_meter = str(row.get("meter_number") or "").strip()
        raw_date = str(row.get("reading_date") or "").strip()
        raw_val = row.get("reading_value")
        raw_remarks = str(row.get("remarks") or "").strip() or None

        if not raw_meter:
            errors.append({"row": row_num, "meter_number": None, "reading_date": raw_date or None, "error": "meter_number is required."})
            continue

        meter = meters_by_num.get(raw_meter.upper())
        if not meter:
            errors.append({"row": row_num, "meter_number": raw_meter, "reading_date": raw_date or None, "error": f"Unknown meter_number '{raw_meter}'."})
            continue

        try:
            parsed_date = _parse_date(row.get("reading_date"))
        except ValueError as exc:
            errors.append({"row": row_num, "meter_number": raw_meter, "reading_date": raw_date or None, "error": str(exc)})
            continue

        try:
            val_float = float(str(raw_val).strip()) if raw_val is not None and str(raw_val).strip() != "" else None
            if val_float is None:
                raise ValueError("reading_value is required")
            if val_float < 0:
                raise ValueError("reading_value cannot be negative")
        except (TypeError, ValueError) as exc:
            errors.append({"row": row_num, "meter_number": raw_meter, "reading_date": parsed_date.isoformat(), "error": f"Invalid reading_value: {exc}"})
            continue

        try:
            is_reset = _parse_bool(row.get("is_reset"))
        except ValueError as exc:
            errors.append({"row": row_num, "meter_number": raw_meter, "reading_date": parsed_date.isoformat(), "error": str(exc)})
            continue

        pair = (meter.id, parsed_date)
        if pair in existing_pairs:
            errors.append({"row": row_num, "meter_number": raw_meter, "reading_date": parsed_date.isoformat(), "error": "Duplicate record: a reading already exists in database for this meter and date."})
            continue
        if pair in seen_in_file:
            errors.append({"row": row_num, "meter_number": raw_meter, "reading_date": parsed_date.isoformat(), "error": "Duplicate record within uploaded file for this meter and date."})
            continue

        seen_in_file.add(pair)
        valid_candidates.append({
            "row_num": row_num,
            "meter": meter,
            "reading_date": parsed_date,
            "reading_value": val_float,
            "remarks": raw_remarks,
            "is_reset": is_reset,
        })

    # Process valid candidates chronologically per meter and validate cumulative monotonicity
    valid_candidates.sort(key=lambda item: (item["meter"].id, item["reading_date"], item["row_num"]))
    affected_meters: dict[int, WaterMeter] = {}
    affected_buildings: set[int] = set()
    imported_count = 0

    for item in valid_candidates:
        meter: WaterMeter = item["meter"]
        rd = item["reading_date"]
        rv = item["reading_value"]
        is_reset = item["is_reset"]

        if meter.meter_type == "Cumulative" and not is_reset:
            prev_r = (
                db.query(WaterReading)
                .filter(WaterReading.meter_id == meter.id, WaterReading.reading_date < rd)
                .order_by(WaterReading.reading_date.desc())
                .first()
            )
            if prev_r and rv < prev_r.reading_value:
                errors.append({
                    "row": item["row_num"],
                    "meter_number": meter.meter_number,
                    "reading_date": rd.isoformat(),
                    "error": f"Cumulative reading ({rv}) is lower than previous reading ({prev_r.reading_value} on {prev_r.reading_date.isoformat()}).",
                })
                continue

            next_r = (
                db.query(WaterReading)
                .filter(WaterReading.meter_id == meter.id, WaterReading.reading_date > rd)
                .order_by(WaterReading.reading_date.asc())
                .first()
            )
            if next_r and not next_r.is_reset and rv > next_r.reading_value:
                errors.append({
                    "row": item["row_num"],
                    "meter_number": meter.meter_number,
                    "reading_date": rd.isoformat(),
                    "error": f"Cumulative reading ({rv}) exceeds later reading ({next_r.reading_value} on {next_r.reading_date.isoformat()}).",
                })
                continue

        reading = WaterReading(
            meter_id=meter.id,
            reading_value=rv,
            consumption=0.0,
            reading_date=rd,
            remarks=item["remarks"],
            is_reset=is_reset,
            source="import",
            recorded_by=current_user.id,
        )
        db.add(reading)
        db.flush()
        affected_meters[meter.id] = meter
        affected_buildings.add(meter.building_id)
        imported_count += 1

    for meter in affected_meters.values():
        recalculate_meter_consumptions(db, meter)

    alerts_generated = 0
    if is_auto_evaluate_alerts_enabled(db):
        cfg = get_alert_settings(db)
        for b_id in affected_buildings:
            building = db.query(Building).filter(Building.id == b_id).first()
            if building:
                alerts_generated += len(evaluate_building_alerts(db, building, cfg=cfg))

    db.commit()
    errors.sort(key=lambda e: e["row"])

    return {
        "total_rows": len(parsed_rows),
        "imported_count": imported_count,
        "failed_count": len(errors),
        "errors": errors,
        "alerts_generated": alerts_generated,
    }

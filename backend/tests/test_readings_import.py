import io
from openpyxl import Workbook


def _setup_building_and_meter(client, admin_headers, staff1_id, unit="L", mtype="Cumulative"):
    b_res = client.post(
        "/api/buildings",
        json={
            "name": "Reading Test Building",
            "address": "10 Water Ave",
            "building_type": "College",
            "floors": 3,
            "assigned_staff_id": staff1_id,
            "daily_usage_limit": 4000,
        },
        headers=admin_headers,
    )
    b_id = b_res.json()["id"]
    m_res = client.post(
        "/api/meters",
        json={
            "meter_number": f"WM-{unit}-01",
            "meter_name": "Test Meter",
            "building_id": b_id,
            "installation_date": "2026-01-01",
            "meter_type": mtype,
            "unit": unit,
            "status": "Active",
        },
        headers=admin_headers,
    )
    return b_id, m_res.json()["id"]


def test_cumulative_readings_validation_and_recalculation(client, users_and_tokens):
    admin_headers = users_and_tokens["admin_headers"]
    staff1_headers = users_and_tokens["staff1_headers"]
    _, meter_id = _setup_building_and_meter(client, admin_headers, users_and_tokens["staff1"].id, unit="kL")

    # Day 1 baseline: 100.0 kL -> consumption 0 L
    r1 = client.post(
        "/api/readings",
        json={"meter_id": meter_id, "reading_value": 100.0, "reading_date": "2026-12-01"},
        headers=staff1_headers,
    )
    assert r1.status_code == 201
    assert r1.json()["consumption"] == 0.0

    # Day 2: 103.5 kL -> consumption 3500 L
    r2 = client.post(
        "/api/readings",
        json={"meter_id": meter_id, "reading_value": 103.5, "reading_date": "2026-12-02"},
        headers=staff1_headers,
    )
    assert r2.status_code == 201
    assert r2.json()["consumption"] == 3500.0

    # Invalid lower reading without reset fails
    bad_low = client.post(
        "/api/readings",
        json={"meter_id": meter_id, "reading_value": 90.0, "reading_date": "2026-12-03"},
        headers=staff1_headers,
    )
    assert bad_low.status_code == 400

    # Staff cannot perform meter reset
    staff_reset = client.post(
        "/api/readings",
        json={"meter_id": meter_id, "reading_value": 2.0, "reading_date": "2026-12-03", "is_reset": True},
        headers=staff1_headers,
    )
    assert staff_reset.status_code == 403

    # Admin CAN perform meter reset
    admin_reset = client.post(
        "/api/readings",
        json={"meter_id": meter_id, "reading_value": 2.0, "reading_date": "2026-12-03", "is_reset": True},
        headers=admin_headers,
    )
    assert admin_reset.status_code == 201
    assert admin_reset.json()["consumption"] == 2000.0

    # Duplicate date fails
    dup = client.post(
        "/api/readings",
        json={"meter_id": meter_id, "reading_value": 105.0, "reading_date": "2026-12-02"},
        headers=staff1_headers,
    )
    assert dup.status_code == 400

    # Editing Day 2 updates consumption accurately
    upd = client.put(
        f"/api/readings/{r2.json()['id']}",
        json={"reading_value": 104.0},
        headers=staff1_headers,
    )
    assert upd.status_code == 200
    assert upd.json()["consumption"] == 4000.0


def test_csv_and_xlsx_import_validation(client, users_and_tokens):
    admin_headers = users_and_tokens["admin_headers"]
    _setup_building_and_meter(client, admin_headers, users_and_tokens["staff1"].id, unit="L")

    csv_payload = (
        "meter_number,reading_date,reading_value,remarks\n"
        "WM-L-01,2026-12-01,10000,Baseline\n"
        "WM-L-01,2026-12-02,12500,Valid day 2\n"
        "WM-L-01,2026-12-02,13000,Duplicate in file\n"
        "UNKNOWN-99,2026-12-03,14000,Bad meter\n"
        "WM-L-01,2026-12-03,9000,Lower than previous\n"
    )
    res = client.post(
        "/api/readings/import",
        files={"file": ("test.csv", csv_payload.encode("utf-8"), "text/csv")},
        headers=admin_headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["imported_count"] == 2
    assert data["failed_count"] == 3
    assert len(data["errors"]) == 3

    # Also test XLSX import
    wb = Workbook()
    ws = wb.active
    ws.append(["meter_number", "reading_date", "reading_value", "remarks"])
    ws.append(["WM-L-01", "2026-12-04", 15500, "Excel row"])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)

    xlsx_res = client.post(
        "/api/readings/import",
        files={"file": ("test.xlsx", buf.read(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=admin_headers,
    )
    assert xlsx_res.status_code == 200
    assert xlsx_res.json()["imported_count"] == 1
    assert xlsx_res.json()["failed_count"] == 0

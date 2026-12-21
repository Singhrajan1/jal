from datetime import date
from app.auth import hash_password
from app.models import Building, User, WaterMeter, WaterReading


def test_demo_data_detection_and_safe_cleanup(client, db_session, users_and_tokens):
    admin_headers = users_and_tokens["admin_headers"]
    staff1_headers = users_and_tokens["staff1_headers"]
    staff1 = users_and_tokens["staff1"]

    # Create a seeded-style demo staff user (unused after demo building is deleted)
    demo_staff = User(
        full_name="Aarav Sharma (Facility Staff)",
        email="aarav.staff@jalrakshak.local",
        hashed_password=hash_password("DemoPass123!"),
        role="staff",
        is_active=True,
    )
    db_session.add(demo_staff)
    db_session.commit()
    db_session.refresh(demo_staff)

    # Create one [DEMO] building assigned to staff1 and one REAL building
    demo_b = Building(
        name="[DEMO] Sample School",
        address="Demo Lane",
        building_type="School",
        floors=2,
        assigned_staff_id=demo_staff.id,
        daily_usage_limit=5000,
    )
    real_b = Building(
        name="Real Village Center",
        address="Main Chowk",
        building_type="Office",
        floors=1,
        assigned_staff_id=staff1.id,
        daily_usage_limit=3000,
    )
    db_session.add_all([demo_b, real_b])
    db_session.commit()
    db_session.refresh(demo_b)
    db_session.refresh(real_b)

    demo_m = WaterMeter(
        meter_number="WM-DEMO-01",
        meter_name="Demo Meter",
        building_id=demo_b.id,
        installation_date=date.today(),
        meter_type="Direct",
        unit="L",
        status="Active",
    )
    real_m = WaterMeter(
        meter_number="WM-REAL-01",
        meter_name="Real Meter",
        building_id=real_b.id,
        installation_date=date.today(),
        meter_type="Direct",
        unit="L",
        status="Active",
    )
    db_session.add_all([demo_m, real_m])
    db_session.commit()
    db_session.refresh(demo_m)
    db_session.refresh(real_m)

    db_session.add_all([
        WaterReading(
            meter_id=demo_m.id,
            reading_value=1200,
            consumption=1200,
            reading_date=date.today(),
            remarks="[DEMO] Daily morning log",
            recorded_by=demo_staff.id,
        ),
        WaterReading(
            meter_id=real_m.id,
            reading_value=800,
            consumption=800,
            reading_date=date.today(),
            remarks="Actual meter reading",
            recorded_by=staff1.id,
        ),
    ])
    db_session.commit()

    # Admin sees both demo and real counts
    st_admin = client.get("/api/dashboard/data-status", headers=admin_headers)
    assert st_admin.status_code == 200
    data = st_admin.json()
    assert data["has_demo_data"] is True
    assert data["demo_buildings"] == 1
    assert data["demo_meters"] == 1
    assert data["demo_readings"] == 1
    assert data["demo_staff_users"] == 1
    assert data["real_buildings"] == 1
    assert data["real_readings"] == 1

    # Staff1 only sees their assigned REAL building (no demo data)
    st_staff = client.get("/api/dashboard/data-status", headers=staff1_headers)
    assert st_staff.status_code == 200
    assert st_staff.json()["has_demo_data"] is False
    assert st_staff.json()["real_buildings"] == 1
    assert st_staff.json()["demo_staff_users"] == 0

    # Non-admin cannot delete demo data
    assert client.delete("/api/dashboard/demo-data?confirm=true", headers=staff1_headers).status_code == 403

    # Admin must confirm explicitly
    assert client.delete("/api/dashboard/demo-data", headers=admin_headers).status_code == 400

    # Safe cleanup removes ONLY demo data + unused demo staff, preserves real records
    res = client.delete(
        "/api/dashboard/demo-data?confirm=true&remove_demo_staff=true",
        headers=admin_headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["removed"]["removed_buildings"] == 1
    assert body["removed"]["removed_meters"] == 1
    assert body["removed"]["removed_readings"] == 1
    assert body["removed"]["removed_demo_staff"] == 1
    assert body["status"]["has_demo_data"] is False
    assert body["status"]["real_buildings"] == 1
    assert body["status"]["real_meters"] == 1
    assert body["status"]["real_readings"] == 1

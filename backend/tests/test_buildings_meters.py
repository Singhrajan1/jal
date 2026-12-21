def test_building_and_meter_crud(client, users_and_tokens):
    admin_headers = users_and_tokens["admin_headers"]
    staff1_id = users_and_tokens["staff1"].id

    # Create building
    b_res = client.post(
        "/api/buildings",
        json={
            "name": "Green Campus School",
            "address": "42 Knowledge Lane",
            "building_type": "School",
            "floors": 4,
            "assigned_staff_id": staff1_id,
            "daily_usage_limit": 5000,
        },
        headers=admin_headers,
    )
    assert b_res.status_code == 201
    b_id = b_res.json()["id"]

    # Update building
    u_res = client.put(
        f"/api/buildings/{b_id}",
        json={"daily_usage_limit": 6500, "floors": 5},
        headers=admin_headers,
    )
    assert u_res.status_code == 200
    assert u_res.json()["daily_usage_limit"] == 6500
    assert u_res.json()["floors"] == 5

    # Create meter
    m_res = client.post(
        "/api/meters",
        json={
            "meter_number": "WM-TEST-01",
            "meter_name": "Main Sump",
            "building_id": b_id,
            "installation_date": "2026-01-01",
            "meter_type": "Cumulative",
            "unit": "kL",
            "status": "Active",
        },
        headers=admin_headers,
    )
    assert m_res.status_code == 201
    m_id = m_res.json()["id"]

    # Duplicate meter number fails
    m_dup = client.post(
        "/api/meters",
        json={
            "meter_number": "WM-TEST-01",
            "meter_name": "Duplicate",
            "building_id": b_id,
            "installation_date": "2026-01-01",
            "meter_type": "Cumulative",
            "unit": "L",
            "status": "Active",
        },
        headers=admin_headers,
    )
    assert m_dup.status_code == 400

    # List & update meter
    assert client.get("/api/meters", headers=admin_headers).json()["total"] == 1
    upd_m = client.put(f"/api/meters/{m_id}", json={"status": "Maintenance"}, headers=admin_headers)
    assert upd_m.status_code == 200
    assert upd_m.json()["status"] == "Maintenance"

    # Delete meter & building
    assert client.delete(f"/api/meters/{m_id}", headers=admin_headers).status_code == 200
    assert client.delete(f"/api/buildings/{b_id}", headers=admin_headers).status_code == 200

def test_reports_tips_settings_and_dashboard(client, users_and_tokens):
    admin_headers = users_and_tokens["admin_headers"]
    staff1_headers = users_and_tokens["staff1_headers"]

    # Tips CRUD
    t_res = client.post(
        "/api/tips",
        json={
            "title": "Fix Tank Overflow",
            "description": "Inspect float switches monthly to prevent silent rooftop overflows.",
            "category": "Building Management",
        },
        headers=admin_headers,
    )
    assert t_res.status_code == 201
    t_id = t_res.json()["id"]

    assert len(client.get("/api/tips", headers=staff1_headers).json()) == 1
    assert client.get("/api/tips/featured", headers=staff1_headers).json()["id"] == t_id
    assert client.delete(f"/api/tips/{t_id}", headers=admin_headers).status_code == 200

    # Settings
    s_upd = client.put(
        "/api/settings",
        json={"settings": {"preferred_unit": "kL", "sudden_increase_threshold_pct": "25"}},
        headers=admin_headers,
    )
    assert s_upd.status_code == 200
    assert s_upd.json()["preferred_unit"] == "kL"

    # Dashboard & Reports
    assert client.get("/api/dashboard/summary", headers=admin_headers).status_code == 200
    assert client.get("/api/dashboard/consumption-trends", headers=admin_headers).status_code == 200
    assert client.get("/api/dashboard/building-comparison", headers=admin_headers).status_code == 200
    assert client.get("/api/reports/daily", headers=admin_headers).status_code == 200
    assert client.get("/api/reports/weekly", headers=admin_headers).status_code == 200
    assert client.get("/api/reports/monthly", headers=admin_headers).status_code == 200

    csv_exp = client.get("/api/reports/export", headers=admin_headers)
    assert csv_exp.status_code == 200
    assert "Reading Date" in csv_exp.text

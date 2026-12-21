from datetime import date


def test_auto_evaluate_alerts_setting_and_validation(client, users_and_tokens):
    admin_headers = users_and_tokens["admin_headers"]

    # Invalid value rejected
    bad = client.put(
        "/api/settings",
        json={"settings": {"auto_evaluate_alerts": "maybe"}},
        headers=admin_headers,
    )
    assert bad.status_code == 400

    # Disable auto evaluation
    off = client.put(
        "/api/settings",
        json={"settings": {"auto_evaluate_alerts": "false"}},
        headers=admin_headers,
    )
    assert off.status_code == 200
    assert off.json()["auto_evaluate_alerts"] == "false"

    b = client.post(
        "/api/buildings",
        json={
            "name": "No Auto Alert Block",
            "address": "10 Main St",
            "building_type": "Office",
            "floors": 2,
            "daily_usage_limit": 1000,
        },
        headers=admin_headers,
    ).json()
    m = client.post(
        "/api/meters",
        json={
            "meter_number": "WM-NOAUTO-01",
            "meter_name": "Main Meter",
            "building_id": b["id"],
            "installation_date": date.today().isoformat(),
            "meter_type": "Direct",
            "unit": "L",
            "status": "Active",
        },
        headers=admin_headers,
    ).json()

    # Over-limit reading should NOT create an alert while auto_evaluate_alerts is false
    r = client.post(
        "/api/readings",
        json={
            "meter_id": m["id"],
            "reading_value": 5000,
            "reading_date": date.today().isoformat(),
        },
        headers=admin_headers,
    )
    assert r.status_code == 201
    assert client.get(f"/api/alerts?building_id={b['id']}", headers=admin_headers).json()["total"] == 0

    # Re-enable auto evaluation and lower daily limit -> triggers alert check
    on = client.put(
        "/api/settings",
        json={"settings": {"auto_evaluate_alerts": "true"}},
        headers=admin_headers,
    )
    assert on.status_code == 200

    upd = client.put(
        f"/api/buildings/{b['id']}",
        json={"daily_usage_limit": 900},
        headers=admin_headers,
    )
    assert upd.status_code == 200
    alerts = client.get(f"/api/alerts?building_id={b['id']}", headers=admin_headers).json()["items"]
    assert any(a["alert_type"] == "high_usage" for a in alerts)

    # Resolve alert once succeeds, resolving again is rejected
    alert_id = alerts[0]["id"]
    res1 = client.put(
        f"/api/alerts/{alert_id}/resolve",
        json={"resolution_notes": "Checked pipe"},
        headers=admin_headers,
    )
    assert res1.status_code == 200
    res2 = client.put(
        f"/api/alerts/{alert_id}/resolve",
        json={"resolution_notes": "Duplicate resolve"},
        headers=admin_headers,
    )
    assert res2.status_code == 400


def test_inactive_user_cannot_be_assigned_to_building(client, users_and_tokens):
    admin_headers = users_and_tokens["admin_headers"]
    staff2 = users_and_tokens["staff2"]

    deact = client.put(
        f"/api/users/{staff2.id}",
        json={"is_active": False},
        headers=admin_headers,
    )
    assert deact.status_code == 200

    res = client.post(
        "/api/buildings",
        json={
            "name": "Inactive Staff Test",
            "address": "12 Oak Lane",
            "building_type": "School",
            "floors": 2,
            "assigned_staff_id": staff2.id,
            "daily_usage_limit": 2000,
        },
        headers=admin_headers,
    )
    assert res.status_code == 400
    assert "inactive" in res.json()["detail"].lower()

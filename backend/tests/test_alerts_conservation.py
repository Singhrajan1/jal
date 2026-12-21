from datetime import date, timedelta


def test_alerts_generation_resolution_and_conservation_score(client, users_and_tokens):
    admin_headers = users_and_tokens["admin_headers"]
    staff1_headers = users_and_tokens["staff1_headers"]

    # Create building with 3000 L daily limit
    b_res = client.post(
        "/api/buildings",
        json={
            "name": "Alert Test Tower",
            "address": "99 Eco Park",
            "building_type": "Office",
            "floors": 5,
            "assigned_staff_id": users_and_tokens["staff1"].id,
            "daily_usage_limit": 3000,
        },
        headers=admin_headers,
    )
    b_id = b_res.json()["id"]

    m_res = client.post(
        "/api/meters",
        json={
            "meter_number": "WM-ALT-01",
            "meter_name": "Tower Direct Meter",
            "building_id": b_id,
            "installation_date": "2026-01-01",
            "meter_type": "Direct",
            "unit": "L",
            "status": "Active",
        },
        headers=admin_headers,
    )
    m_id = m_res.json()["id"]

    # Without readings, conservation score indicates Insufficient Data
    sc_empty = client.get(f"/api/conservation/scores/{b_id}", headers=staff1_headers)
    assert sc_empty.status_code == 200
    assert sc_empty.json()["current"]["category"] == "Insufficient Data"

    today = date.today()
    # 5 normal days (~2000 L/day)
    for offset in range(7, 2, -1):
        dt = (today - timedelta(days=offset)).isoformat()
        client.post(
            "/api/readings",
            json={"meter_id": m_id, "reading_value": 2000, "reading_date": dt},
            headers=staff1_headers,
        )

    # 3 consecutive high-usage days (~5000 L/day > 3000 limit and > +30% spike)
    for offset in range(2, -1, -1):
        dt = (today - timedelta(days=offset)).isoformat()
        client.post(
            "/api/readings",
            json={"meter_id": m_id, "reading_value": 5000, "reading_date": dt},
            headers=staff1_headers,
        )

    alerts_res = client.get(f"/api/alerts?building_id={b_id}", headers=staff1_headers)
    assert alerts_res.status_code == 200
    alerts = alerts_res.json()["items"]
    alert_types = {a["alert_type"] for a in alerts}
    assert "high_usage" in alert_types
    assert "sudden_increase" in alert_types
    assert "possible_leakage" in alert_types

    # Duplicate alerts must NOT be created if evaluated again
    before_count = len(alerts)
    client.post("/api/alerts/evaluate", headers=staff1_headers)
    after_count = len(client.get(f"/api/alerts?building_id={b_id}", headers=staff1_headers).json()["items"])
    assert after_count == before_count

    # Acknowledge & Resolve alert as authorized staff
    first_alert_id = alerts[0]["id"]
    ack = client.put(
        f"/api/alerts/{first_alert_id}/acknowledge",
        json={"resolution_notes": "Inspecting main valve"},
        headers=staff1_headers,
    )
    assert ack.status_code == 200
    assert ack.json()["status"] == "Acknowledged"

    res = client.put(
        f"/api/alerts/{first_alert_id}/resolve",
        json={"resolution_notes": "Fixed overhead float valve"},
        headers=staff1_headers,
    )
    assert res.status_code == 200
    assert res.json()["status"] == "Resolved"

    # Unauthorized staff2 cannot resolve staff1's alert
    assert (
        client.put(f"/api/alerts/{alerts[1]['id']}/resolve", headers=users_and_tokens["staff2_headers"]).status_code
        == 403
    )

    # Conservation score is now computed between 0 and 100
    sc_now = client.get(f"/api/conservation/scores/{b_id}", headers=staff1_headers)
    assert sc_now.status_code == 200
    cur = sc_now.json()["current"]
    assert cur["score_breakdown"]["has_sufficient_data"] is True
    assert 0 <= cur["score"] <= 100

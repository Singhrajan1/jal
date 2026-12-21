from datetime import date
from unittest.mock import MagicMock, patch
from app.config import settings
from app.models import Building, WaterMeter, WaterReading


def test_assistant_requires_auth_and_hides_keys(client, users_and_tokens, monkeypatch):
    # Unauthenticated requests must be rejected
    assert client.get("/api/assistant/status").status_code == 401
    assert client.get("/api/assistant/insights").status_code == 401
    assert client.post("/api/assistant/chat", json={"message": "hello"}).status_code == 401

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "super-secret-gemini-key-123")
    monkeypatch.setattr(settings, "AI_PROVIDER", "gemini")

    res = client.get("/api/assistant/status", headers=users_and_tokens["admin_headers"])
    assert res.status_code == 200
    body = res.json()
    assert body["mode"] == "gemini"
    assert body["external_ai_configured"] is True
    assert "super-secret-gemini-key-123" not in str(body)


def test_assistant_rbac_insights_and_bilingual_fallback(client, db_session, users_and_tokens, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    monkeypatch.setattr(settings, "AI_PROVIDER", "auto")

    staff1 = users_and_tokens["staff1"]
    staff1_headers = users_and_tokens["staff1_headers"]
    staff2_headers = users_and_tokens["staff2_headers"]

    # Staff2 with no assigned buildings gets insufficient data / empty setup insight
    empty_ins = client.get("/api/assistant/insights?lang=hi", headers=staff2_headers)
    assert empty_ins.status_code == 200
    assert empty_ins.json()["data_source"] == "none"
    assert "पहली बिल्डिंग" in empty_ins.json()["insights"][0]["title"]

    # Create a real building assigned only to staff1 with over-limit usage
    b = Building(
        name="Gram Panchayat Office",
        address="Village Road",
        building_type="Office",
        floors=1,
        assigned_staff_id=staff1.id,
        daily_usage_limit=1000,
    )
    db_session.add(b)
    db_session.commit()
    db_session.refresh(b)

    m = WaterMeter(
        meter_number="WM-GP-01",
        meter_name="Main Valve Meter",
        building_id=b.id,
        installation_date=date.today(),
        meter_type="Direct",
        unit="L",
        status="Active",
    )
    db_session.add(m)
    db_session.commit()
    db_session.refresh(m)

    db_session.add(
        WaterReading(
            meter_id=m.id,
            reading_value=1800,
            consumption=1800,
            reading_date=date.today(),
            remarks="Real morning log",
            recorded_by=staff1.id,
        )
    )
    db_session.commit()

    # Staff1 sees their building's over-limit insight
    ins_en = client.get("/api/assistant/insights?lang=en", headers=staff1_headers).json()
    assert ins_en["data_source"] == "real"
    assert any("Gram Panchayat Office" in i["title"] for i in ins_en["insights"])

    # Staff2 MUST NOT see staff1's building in chat or insights
    chat_s2 = client.post(
        "/api/assistant/chat",
        json={"message": "Summarize my water data", "language": "en"},
        headers=staff2_headers,
    )
    assert chat_s2.status_code == 200
    assert "Gram Panchayat Office" not in chat_s2.json()["reply"]
    assert chat_s2.json()["used_fallback"] is True

    # Staff1 gets grounded numbers in Hindi
    chat_s1_hi = client.post(
        "/api/assistant/chat",
        json={"message": "पानी की खपत का सारांश बताओ", "language": "hi"},
        headers=staff1_headers,
    )
    assert chat_s1_hi.status_code == 200
    assert "1,800" in chat_s1_hi.json()["reply"]
    assert chat_s1_hi.json()["used_fallback"] is True


def test_assistant_external_ai_no_pii_and_error_fallback(client, users_and_tokens, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "fake-test-key")
    monkeypatch.setattr(settings, "AI_PROVIDER", "gemini")

    captured_payloads = []

    class FakeClientCM:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, json=None, headers=None):
            captured_payloads.append({"url": url, "json": json, "headers": headers})
            resp = MagicMock()
            resp.raise_for_status.return_value = None
            resp.json.return_value = {
                "candidates": [{"content": {"parts": [{"text": "Mocked safe reply."}]}}]
            }
            return resp

    class FailingClientCM(FakeClientCM):
        def post(self, url, json=None, headers=None):
            raise RuntimeError("timeout")

    with patch("app.services.assistant.httpx.Client", FakeClientCM):
        ok = client.post(
            "/api/assistant/chat",
            json={"message": "How do I add a reading?", "language": "en"},
            headers=users_and_tokens["staff1_headers"],
        )
        assert ok.status_code == 200
        assert ok.json()["reply"] == "Mocked safe reply."
        assert ok.json()["used_fallback"] is False
        assert ok.json()["mode"] == "gemini"
        assert "staff1@test.local" not in str(captured_payloads[0]["json"])
        assert captured_payloads[0]["headers"]["x-goog-api-key"] == "fake-test-key"

    # Simulate upstream failure -> graceful fallback
    with patch("app.services.assistant.httpx.Client", FailingClientCM):
        fb = client.post(
            "/api/assistant/chat",
            json={"message": "How do I add a reading?", "language": "en"},
            headers=users_and_tokens["staff1_headers"],
        )
        assert fb.status_code == 200
        assert fb.json()["used_fallback"] is True
        assert fb.json()["mode"] == "fallback"
        assert "Water Readings" in fb.json()["reply"]

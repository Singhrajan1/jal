"""Comprehensive tests for hardware-ready IoT, telemetry, tanks, distribution loss, and SSE."""

from datetime import date, datetime, timedelta, timezone
from app.iot.adapters.mqtt_adapter import MqttTelemetryAdapter
from app.services.distribution import calculate_water_loss


def test_device_registration_auth_and_token_hiding(client, users_and_tokens):
    admin_h = users_and_tokens["admin_headers"]
    staff_h = users_and_tokens["staff1_headers"]

    # Create building for device assignment
    b_res = client.post(
        "/api/buildings",
        json={
            "name": "IoT Test Block",
            "address": "Campus Road 1",
            "building_type": "College",
            "floors": 3,
            "assigned_staff_id": users_and_tokens["staff1"].id,
            "daily_usage_limit": 5000,
            "latitude": 28.6139,
            "longitude": 77.2090,
        },
        headers=admin_h,
    )
    assert b_res.status_code == 201
    building_id = b_res.json()["id"]

    # Staff cannot register devices
    forbidden = client.post(
        "/api/iot/devices",
        json={"device_uid": "ESP32-STAFF", "name": "Unauthorized"},
        headers=staff_h,
    )
    assert forbidden.status_code == 403

    # Admin registers device and receives one-time API token
    dev_res = client.post(
        "/api/iot/devices",
        json={
            "device_uid": "ESP32-NODE-01",
            "name": "Overhead Tank Node",
            "board_type": "ESP32",
            "building_id": building_id,
            "protocol": "both",
            "heartbeat_interval_sec": 120,
        },
        headers=admin_h,
    )
    assert dev_res.status_code == 201
    dev = dev_res.json()
    raw_token = dev["api_token"]
    assert raw_token.startswith("jr_dev_")
    assert dev["api_token_prefix"] == raw_token[:16]

    # Subsequent GET must NEVER expose raw API token
    get_res = client.get(f"/api/iot/devices/{dev['id']}", headers=admin_h)
    assert get_res.status_code == 200
    assert "api_token" not in get_res.json()

    # Unauthenticated telemetry rejected
    unauth = client.post(
        "/api/iot/telemetry",
        json={
            "device_id": "ESP32-NODE-01",
            "sensor_id": "FLOW-01",
            "sensor_type": "water_flow",
            "value": 100,
            "unit": "L",
        },
    )
    assert unauth.status_code == 401

    # Wrong token rejected
    bad_tok = client.post(
        "/api/iot/telemetry",
        json={
            "device_id": "ESP32-NODE-01",
            "sensor_id": "FLOW-01",
            "sensor_type": "water_flow",
            "value": 100,
            "unit": "L",
        },
        headers={"X-Device-Token": "jr_dev_invalid_token_1234567890"},
    )
    assert bad_tok.status_code == 401

    # Spoofing a different device_id with valid token rejected
    spoof = client.post(
        "/api/iot/telemetry",
        json={
            "device_id": "OTHER-DEVICE-99",
            "sensor_id": "FLOW-01",
            "sensor_type": "water_flow",
            "value": 100,
            "unit": "L",
        },
        headers={"X-Device-Token": raw_token},
    )
    assert spoof.status_code == 400

    # Token rotation invalidates old token immediately
    rot = client.post(f"/api/iot/devices/{dev['id']}/rotate-token", headers=admin_h)
    assert rot.status_code == 200
    new_token = rot.json()["api_token"]
    assert new_token != raw_token

    old_after_rot = client.post(
        "/api/iot/telemetry",
        json={
            "device_id": "ESP32-NODE-01",
            "sensor_id": "FLOW-01",
            "sensor_type": "water_flow",
            "value": 120,
            "unit": "L",
        },
        headers={"X-Device-Token": raw_token},
    )
    assert old_after_rot.status_code == 401


def test_telemetry_deduplication_tank_ultrasonic_and_alerts(client, users_and_tokens):
    admin_h = users_and_tokens["admin_headers"]

    b_id = client.post(
        "/api/buildings",
        json={
            "name": "Hostel Block A",
            "address": "North Campus",
            "building_type": "Residential Society",
            "floors": 4,
            "daily_usage_limit": 8000,
        },
        headers=admin_h,
    ).json()["id"]

    # Register tank with ultrasonic geometry (height 200cm, dead zone 10cm)
    tank = client.post(
        "/api/tanks",
        json={
            "code": "TNK-H-01",
            "name": "Hostel Rooftop Tank",
            "building_id": b_id,
            "capacity_litres": 10000,
            "height_cm": 200,
            "sensor_dead_zone_cm": 10,
            "full_threshold_pct": 95,
            "approaching_full_pct": 85,
            "low_threshold_pct": 20,
            "empty_threshold_pct": 5,
        },
        headers=admin_h,
    ).json()

    # Register device + ultrasonic sensor linked to tank + flow sensor linked to meter
    dev = client.post(
        "/api/iot/devices",
        json={"device_uid": "ESP32-ROOF-01", "name": "Roof Node", "building_id": b_id},
        headers=admin_h,
    ).json()
    token = dev["api_token"]

    client.post(
        "/api/iot/sensors",
        json={
            "device_id": dev["id"],
            "sensor_uid": "ULTRA-01",
            "name": "Tank Ultrasonic",
            "sensor_type": "ultrasonic_distance",
            "unit": "cm",
            "tank_id": tank["id"],
        },
        headers=admin_h,
    )

    # Dynamic custom sensor type registration without code changes
    custom_st = client.post(
        "/api/iot/sensor-types",
        json={
            "type_key": "turbidity_custom",
            "display_name": "Turbidity Optical Probe",
            "category": "quality",
            "default_unit": "NTU",
        },
        headers=admin_h,
    )
    assert custom_st.status_code == 201

    # Ultrasonic air gap = 14 cm -> with 10 cm dead zone => water height = 200 - (14 - 10) = 196 cm => 98% FULL!
    payload = {
        "event_id": "evt-ultra-unique-001",
        "device_id": "ESP32-ROOF-01",
        "sensor_id": "ULTRA-01",
        "sensor_type": "ultrasonic_distance",
        "value": 14,
        "unit": "cm",
        "data_source": "sensor",
    }
    res1 = client.post("/api/iot/telemetry", json=payload, headers={"X-Device-Token": token})
    assert res1.status_code == 200
    body1 = res1.json()
    assert body1["status"] == "accepted"
    assert body1["tank_updated"] == tank["id"]
    assert body1["alerts_generated"] >= 1

    # Verify tank updated to 98% full
    t_list = client.get("/api/tanks", headers=admin_h).json()
    assert t_list[0]["current_level_pct"] == 98.0
    assert t_list[0]["status"] == "full"
    assert t_list[0]["last_data_source"] == "sensor"

    # Duplicate event_id suppressed safely
    res_dup = client.post("/api/iot/telemetry", json=payload, headers={"X-Device-Token": token})
    assert res_dup.status_code == 200
    assert res_dup.json()["status"] == "duplicate"

    # Delayed timestamp flagged as delayed (still saved!)
    old_ts = (datetime.now(timezone.utc) - timedelta(hours=5)).isoformat()
    res_delayed = client.post(
        "/api/iot/telemetry",
        json={
            "event_id": "evt-ultra-delayed-002",
            "device_id": "ESP32-ROOF-01",
            "sensor_id": "ULTRA-01",
            "sensor_type": "ultrasonic_distance",
            "timestamp": old_ts,
            "value": 100,
            "unit": "cm",
            "data_source": "sensor",
        },
        headers={"X-Device-Token": token},
    )
    assert res_delayed.status_code == 200
    assert res_delayed.json()["status"] == "delayed"

    # Verify full-tank alert exists and can be filtered by tank_id
    alerts = client.get(f"/api/alerts?tank_id={tank['id']}", headers=admin_h).json()
    assert alerts["total"] == 1
    assert alerts["items"][0]["alert_type"] == "tank_full"
    assert alerts["items"][0]["event_key"] == f"tank:{tank['id']}:tank_full"


def test_water_distribution_loss_calculation_and_alert(client, users_and_tokens):
    admin_h = users_and_tokens["admin_headers"]

    # Pure formula verification
    calc_normal = calculate_water_loss(1000, 985, loss_threshold_pct=5.0, loss_tolerance_litres=20.0)
    assert calc_normal["status"] == "normal"
    assert calc_normal["water_loss_litres"] == 15.0

    calc_loss = calculate_water_loss(1000, 820, loss_threshold_pct=5.0, loss_tolerance_litres=20.0)
    assert calc_loss["status"] == "loss_detected"
    assert calc_loss["water_loss_litres"] == 180.0
    assert calc_loss["water_loss_pct"] == 18.0

    calc_zero = calculate_water_loss(0, 0)
    assert calc_zero["water_loss_pct"] == 0.0

    # End-to-end API flow
    b_id = client.post(
        "/api/buildings",
        json={
            "name": "Science Wing",
            "address": "East Ave",
            "building_type": "School",
            "floors": 2,
            "daily_usage_limit": 4000,
        },
        headers=admin_h,
    ).json()["id"]

    node_a = client.post(
        "/api/distribution/nodes",
        json={"code": "PT-A", "name": "Main Sump", "node_type": "source", "latitude": 28.613, "longitude": 77.208},
        headers=admin_h,
    ).json()
    node_b = client.post(
        "/api/distribution/nodes",
        json={"code": "PT-B", "name": "Science Wing Inlet", "node_type": "building", "building_id": b_id, "latitude": 28.616, "longitude": 77.212},
        headers=admin_h,
    ).json()

    pipe = client.post(
        "/api/distribution/pipelines",
        json={
            "code": "PIPE-AB",
            "name": "East Feeder Line",
            "from_node_id": node_a["id"],
            "to_node_id": node_b["id"],
            "loss_threshold_pct": 5.0,
            "loss_tolerance_litres": 20.0,
        },
        headers=admin_h,
    ).json()

    # Log unusual water loss: 1000 L dispatched vs 800 L received -> 20% loss
    rec_res = client.post(
        f"/api/distribution/pipelines/{pipe['id']}/records",
        json={"dispatched_litres": 1000, "received_litres": 800, "data_source": "manual"},
        headers=admin_h,
    )
    assert rec_res.status_code == 201
    assert rec_res.json()["record"]["water_loss_litres"] == 200.0
    assert rec_res.json()["record"]["water_loss_pct"] == 20.0
    assert rec_res.json()["record"]["status"] == "loss_detected"
    assert rec_res.json()["alert_generated"] is True

    # Dashboard summary reflects possible_water_losses
    dash = client.get("/api/dashboard/summary", headers=admin_h).json()
    assert dash["possible_water_losses"] == 1
    assert dash["total_pipelines"] == 1


def test_mqtt_adapter_topic_parsing_and_system_health(client, users_and_tokens):
    adapter = MqttTelemetryAdapter()
    payload = adapter.parse_raw(
        b'{"sensor_type":"water_flow","value":450.5,"unit":"L","event_id":"mqtt-1"}',
        topic="jalrakshak/devices/ESP8266-01/FLOW-A/telemetry",
    )
    assert payload.device_id == "ESP8266-01"
    assert payload.sensor_id == "FLOW-A"
    assert payload.value == 450.5
    assert payload.data_source == "sensor"

    health = client.get("/api/system/health", headers=users_and_tokens["admin_headers"])
    assert health.status_code == 200
    data = health.json()
    assert data["database"]["status"] == "connected"
    assert data["realtime"]["protocol"] == "sse"
    assert "mqtt" in data

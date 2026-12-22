# JalRakshak Hardware & IoT Integration Guide

This guide is written for **Electrical / Electronics Engineering students and embedded developers** who are building physical water-monitoring gadgets (ESP32, ESP8266, Arduino, Raspberry Pi, or custom boards) to connect to **JalRakshak** — with **zero changes required to the dashboard or backend code**.

---

## 1. Architecture Overview

JalRakshak uses a **hardware-independent telemetry pipeline**:

```text
[ESP32 / ESP8266 / Arduino / RPi]
        │
        ├── HTTP/REST POST (/api/iot/telemetry)   ──┐
        └── MQTT Publish (jalrakshak/devices/...) ──┼──> Telemetry Adapter
                                                    │         │
                                                    │    Validation & Dedup (event_id)
                                                    │         │
                                                    │    Calibration (scale + offset)
                                                    │         │
                                                    │    Database Storage (SQLite / SQL)
                                                    │         │
                                                    ├──> Auto-update Water Meter Reading & Consumption
                                                    ├──> Auto-update Smart Tank Level & % Fill
                                                    ├──> Evaluate Threshold / Full-Tank / Leak Alerts
                                                    └──> Push Real-Time SSE Update + Sound Chime to UI
```

---

## 2. Supported Microcontrollers & Boards

| Board | Recommended Protocol | Notes |
|---|---|---|
| **ESP32 / ESP32-S3** | HTTP/HTTPS or MQTT | Recommended. Built-in Wi-Fi, great for ultrasonic + flow sensors. |
| **ESP8266 (NodeMCU / Wemos D1)** | HTTP/HTTPS or MQTT | Lightweight Wi-Fi option for single tank or flow nodes. |
| **Arduino Uno / Nano / Mega** | USB Serial -> Python Bridge (`firmware/arduino_serial_bridge/`) | No built-in Wi-Fi; bridge script posts standardized JSON to API. |
| **Raspberry Pi / Pi Zero W** | HTTP or MQTT | Ideal for multi-sensor gateways or RS485/Modbus industrial meters. |
| **Custom MCU (STM32 / LoRa / NB-IoT)** | HTTP or MQTT via gateway | Only needs to match the standardized JSON schema below. |

---

## 3. Supported Sensor Categories & Expected Units

| `sensor_type` | Example Hardware | Recommended `unit` | How JalRakshak Uses It |
|---|---|---|---|
| `water_flow` | YF-S201, YF-B1, turbine, electromagnetic | `L`, `kL`, `L/min` | Linked to a `WaterMeter` to log cumulative/direct readings automatically. |
| `water_level` | Submersible hydrostatic, float array | `%`, `L`, `kL`, `cm` | Linked to a `WaterTank` to update live level & trigger alerts. |
| `ultrasonic_distance` | HC-SR04, JSN-SR04T (waterproof) | `cm`, `mm`, `m` | Air-gap distance from sensor to water surface. Backend converts to `%` using tank `height_cm` and `sensor_dead_zone_cm`. |
| `water_pressure` | G1/4 0-1.2 MPa transducer | `bar`, `psi`, `kPa` | Monitors pipeline pressure drops and burst pipes. |
| `leak_detection` | Soil/flood contact sensor | `bool` (`1`=leak, `0`=dry) | Triggers immediate critical `sensor_leak_detected` alert. |
| `water_quality` | TDS, pH, turbidity, DS18B20 | `ppm`, `pH`, `NTU`, `C` | Tracks water quality thresholds. |
| `custom` | Any future sensor gadget | Any unit string | Stored in telemetry log and checked against `min_threshold` / `max_threshold`. |

### Wiring Safety Reminders (Electrical Notes)
- **Voltage divider on HC-SR04 / JSN-SR04T ECHO pin** when using **ESP32/ESP8266** (3.3V logic): step down 5V ECHO output using 1kΩ / 2kΩ resistors so you don't damage the GPIO.
- Use **JSN-SR04T** (waterproof transducer) instead of bare HC-SR04 inside humid overhead tanks.
- Never place mains AC relays near unisolated water sensors; use opto-isolated modules with proper enclosures.

---

## 4. Step-by-Step: Integrating a New Device (No Code Changes!)

1. **Log in as Admin** on JalRakshak and open **IoT Devices** (`/devices`).
2. Click **Register Device**:
   - Enter a unique `device_uid` (example: `ESP32-ROOF-01`).
   - Select board type (`ESP32`, `ESP8266`, `Arduino`, `Raspberry Pi`, `Other`).
   - Assign it to a Building.
   - Choose protocol (`http`, `mqtt`, or `both`).
3. **Save the One-Time API Token (`jr_dev_...`)**:
   - It is shown **only once** and stored securely as a salted PBKDF2 hash.
   - Never commit this token to Git! Put it in your firmware's ignored `config.h` file.
4. **Attach Sensors** under the device:
   - Enter `sensor_uid` (example: `ULTRA-01`).
   - Select `sensor_type` (or create a brand-new one using **New Sensor Type**).
   - Optionally link to a **Water Tank** (for automatic tank level updates + full-tank sound alerts) or a **Water Meter** (for automatic consumption tracking).
5. **Start Sending Readings** using HTTP or MQTT below!

---

## 5. Standardized Telemetry JSON Format

Every board sends the exact same structure:

```json
{
  "event_id": "ESP32-ROOF-01-1734889200-01",
  "device_id": "ESP32-ROOF-01",
  "sensor_id": "ULTRA-01",
  "sensor_type": "ultrasonic_distance",
  "building_id": 1,
  "timestamp": "2026-12-22T17:10:00Z",
  "value": 18.5,
  "unit": "cm",
  "data_source": "sensor",
  "coordinates": {
    "latitude": 28.6139,
    "longitude": 77.2090
  },
  "metadata": {
    "rssi": -62,
    "battery_v": 3.87,
    "firmware": "1.0.0"
  }
}
```

### Field Reference
- `event_id` *(optional, strongly recommended)*: Unique string per measurement. If Wi-Fi retries send the same payload twice, JalRakshak detects the duplicate and returns `"status": "duplicate"` without double-counting!
- `device_id` *(required)*: Must match the registered `device_uid`. A token for Device A **cannot** submit data pretending to be Device B.
- `sensor_id` *(required)*: Must match the `sensor_uid` attached to the device.
- `sensor_type` *(required)*: Registered sensor type key (`water_flow`, `ultrasonic_distance`, etc.).
- `timestamp` *(optional)*: ISO-8601 UTC timestamp. Defaults to server UTC time. Old timestamps (> 1 hour) are accepted and marked `"status": "delayed"`.
- `value` *(required)*: Finite number (`NaN` and `Infinity` are rejected).
- `unit` *(required)*: Measurement unit (`L`, `kL`, `%`, `cm`, `bar`, `bool`, etc.).
- `data_source` *(optional)*: `"sensor"` (real hardware), `"manual"`, or `"simulation"` (always use `"simulation"` while bench-testing!).

---

## 6. HTTP / REST API Endpoint

### Single Reading
- **URL:** `POST http://<YOUR_SERVER>:8000/api/iot/telemetry` *(use `https://` in production!)*
- **Headers:**
  - `Content-Type: application/json`
  - `X-Device-Token: jr_dev_your_secret_token`
- **Alternative Auth Header:** `Authorization: Bearer jr_dev_your_secret_token`

### Batch Upload (great for buffering offline readings on SD card/SPIFFS)
- **URL:** `POST /api/iot/telemetry/batch`
- **Body:** `{ "readings": [ { ... }, { ... } ] }`

### Quick cURL Test
```bash
curl -X POST http://localhost:8000/api/iot/telemetry \
  -H "Content-Type: application/json" \
  -H "X-Device-Token: jr_dev_REPLACE_WITH_YOUR_TOKEN" \
  -d '{
    "event_id": "bench-test-001",
    "device_id": "ESP32-ROOF-01",
    "sensor_id": "ULTRA-01",
    "sensor_type": "ultrasonic_distance",
    "value": 15.0,
    "unit": "cm",
    "data_source": "simulation"
  }'
```

---

## 7. MQTT Topic & Payload Structure

To enable live MQTT ingestion on the backend:
1. Install `paho-mqtt` inside `backend/.venv`: `pip install paho-mqtt`
2. Configure `backend/.env`:
   ```env
   MQTT_ENABLED=true
   MQTT_BROKER_HOST=broker.your-domain.com
   MQTT_BROKER_PORT=8883
   MQTT_USERNAME=jalrakshak
   MQTT_PASSWORD=your_broker_password
   MQTT_USE_TLS=true
   MQTT_TOPIC_PREFIX=jalrakshak/devices
   ```
3. Publish JSON payloads from your microcontroller to:
   ```text
   jalrakshak/devices/{device_uid}/{sensor_uid}/telemetry
   ```
   Example topic: `jalrakshak/devices/ESP32-ROOF-01/ULTRA-01/telemetry`

---

## 8. Real-Time SSE Event Stream (Frontend Integration)

Frontend dashboards connect via Server-Sent Events:
- **Endpoint:** `GET /api/events/stream?token=<USER_JWT>`
- **Emitted Events:**
  - `connected`
  - `telemetry_received`
  - `reading_created`
  - `tank_updated`
  - `distribution_recorded`
  - `alert_created` (triggers visual toast + sound alert if unmuted!)
  - `alert_updated`
  - `device_updated`

---

## 9. Adding a Completely New Sensor Type

Suppose you later build a **pH + Dissolved Oxygen** or **Acoustic Pipe Vibration** sensor:
1. Open **IoT Devices → New Sensor Type**.
2. Fill in `type_key` (e.g., `pipe_vibration`), `display_name`, `category`, and `default_unit` (e.g., `Hz`).
3. Attach a sensor of that type to your device and set `min_threshold` / `max_threshold`.
4. Send JSON with `"sensor_type": "pipe_vibration"` and `"unit": "Hz"`.
5. No frontend or backend code edits needed!

---

## 10. Example Firmware Included

- [`firmware/esp32_jalrakshak/esp32_jalrakshak.ino`](../firmware/esp32_jalrakshak/esp32_jalrakshak.ino) — Complete ESP32 Wi-Fi + HTTP POST sketch with ultrasonic + flow reading, `event_id` deduplication, reconnect, and backoff retry.
- [`firmware/esp32_jalrakshak/config.h.example`](../firmware/esp32_jalrakshak/config.h.example) — Secret-free configuration template.
- [`firmware/arduino_serial_bridge/arduino_serial_bridge.ino`](../firmware/arduino_serial_bridge/arduino_serial_bridge.ino) — Arduino Uno/Nano sketch outputting standardized JSON lines over USB Serial.
- [`firmware/arduino_serial_bridge/bridge.py`](../firmware/arduino_serial_bridge/bridge.py) — Python USB-to-HTTP forwarder with retry and token auth.

---

## 11. Safe Bench Testing Without Corrupting Real Data

- Always set `"data_source": "simulation"` during bench testing so readings are clearly labeled **Test Simulation** across tables, tanks, and dashboards.
- Create a dedicated test tank/device (e.g., `ESP32-BENCH-01`) for calibration experiments.
- Remember: **never claim physical hardware is connected** until actual telemetry from the physical board appears as `"data_source": "sensor"` inside **Live Monitor**.

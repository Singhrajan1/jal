/*
 * JalRakshak ESP32 Smart Water Node (Reference Firmware)
 *
 * Reads:
 *   1. Waterproof Ultrasonic Distance Sensor (JSN-SR04T / HC-SR04) -> Tank level air gap (cm)
 *   2. Hall-Effect Water Flow Sensor (YF-S201) -> Cumulative flow (Litres)
 *
 * Features:
 *   - Standardized JalRakshak JSON telemetry format
 *   - Secure X-Device-Token authentication (kept in ignored config.h)
 *   - Unique event_id per reading for duplicate suppression on retry
 *   - Wi-Fi reconnection and exponential HTTP backoff retry
 *
 * Safety note: Use a 1k/2k voltage divider on 5V ECHO pins before connecting to ESP32 3.3V GPIO!
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include "config.h"

// Pin Assignments (adjust to match your wiring)
const int TRIG_PIN = 5;
const int ECHO_PIN = 18;
const int FLOW_PIN = 19;

// YF-S201 calibration: ~450 pulses per Litre (calibrate with a known 1L bottle!)
const float PULSES_PER_LITRE = 450.0;

volatile unsigned long flowPulseCount = 0;
unsigned long eventSeq = 0;
unsigned long lastSendMs = 0;

void IRAM_ATTR onFlowPulse() {
  flowPulseCount++;
}

float readUltrasonicDistanceCm() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  // Timeout 30ms (~5m max range)
  long durationUs = pulseIn(ECHO_PIN, HIGH, 30000);
  if (durationUs == 0) {
    return -1.0; // Sensor timeout / missing reading — never report as 0!
  }
  return (durationUs * 0.0343f) / 2.0f;
}

void ensureWiFiConnected() {
  if (WiFi.status() == WL_CONNECTED) return;

  Serial.print("[WiFi] Connecting to ");
  Serial.println(WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("[WiFi] Connected! IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("[WiFi] Connection failed; will retry next cycle.");
  }
}

bool sendTelemetry(const char* sensorUid, const char* sensorType, float value, const char* unit) {
  if (WiFi.status() != WL_CONNECTED) {
    return false;
  }

  eventSeq++;
  String eventId = String(DEVICE_UID) + "-" + String(millis()) + "-" + String(eventSeq);
  String payload = "{";
  payload += "\"event_id\":\"" + eventId + "\",";
  payload += "\"device_id\":\"" + String(DEVICE_UID) + "\",";
  payload += "\"sensor_id\":\"" + String(sensorUid) + "\",";
  payload += "\"sensor_type\":\"" + String(sensorType) + "\",";
  payload += "\"value\":" + String(value, 2) + ",";
  payload += "\"unit\":\"" + String(unit) + "\",";
  payload += "\"data_source\":\"" + String(DATA_SOURCE) + "\",";
  payload += "\"metadata\":{\"rssi\":" + String(WiFi.RSSI()) + ",\"firmware\":\"1.0.0\"}";
  payload += "}";

  for (int attempt = 1; attempt <= 3; attempt++) {
    HTTPClient http;
    http.begin(JALRAKSHAK_API_URL);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Device-Token", DEVICE_API_TOKEN);
    http.setTimeout(8000);

    int code = http.POST(payload);
    String body = http.getString();
    http.end();

    if (code >= 200 && code < 300) {
      Serial.printf("[HTTP %d] Sent %s = %.2f %s -> %s\n", code, sensorUid, value, unit, body.c_str());
      return true;
    }

    Serial.printf("[HTTP %d] Attempt %d failed for %s: %s\n", code, attempt, sensorUid, body.c_str());
    delay(1000 * attempt); // Simple backoff
  }
  return false;
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(FLOW_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(FLOW_PIN), onFlowPulse, FALLING);

  ensureWiFiConnected();
  Serial.println("[JalRakshak] Node initialized.");
}

void loop() {
  if (millis() - lastSendMs < SEND_INTERVAL_MS) {
    delay(100);
    return;
  }
  lastSendMs = millis();

  ensureWiFiConnected();

  // 1. Ultrasonic Tank Distance
  float distanceCm = readUltrasonicDistanceCm();
  if (distanceCm > 0.0) {
    sendTelemetry(ULTRA_SENSOR_UID, "ultrasonic_distance", distanceCm, "cm");
  } else {
    Serial.println("[Sensor] Ultrasonic read timed out; skipping (not sending fake 0).");
  }

  // 2. Cumulative Water Flow
  noInterrupts();
  unsigned long pulses = flowPulseCount;
  interrupts();
  float totalLitres = pulses / PULSES_PER_LITRE;
  sendTelemetry(FLOW_SENSOR_UID, "water_flow", totalLitres, "L");
}

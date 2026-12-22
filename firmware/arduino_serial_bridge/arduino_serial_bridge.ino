/*
 * JalRakshak Arduino Uno / Nano Serial Telemetry Sketch
 * Outputs one JSON line per reading over USB Serial (115200 baud).
 * Use companion script bridge.py on a PC / Raspberry Pi to forward securely to JalRakshak API.
 */

const int TRIG_PIN = 9;
const int ECHO_PIN = 10;
const int LEAK_PIN = 4; // Digital leak moisture sensor module

const char* DEVICE_UID = "ARDUINO-BENCH-01";
unsigned long seqNum = 0;

float readDistanceCm() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  if (duration == 0) return -1.0;
  return (duration * 0.0343) / 2.0;
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(LEAK_PIN, INPUT);
}

void loop() {
  float dist = readDistanceCm();
  if (dist > 0) {
    seqNum++;
    Serial.print("{\"event_id\":\"");
    Serial.print(DEVICE_UID);
    Serial.print("-");
    Serial.print(seqNum);
    Serial.print("\",\"device_id\":\"");
    Serial.print(DEVICE_UID);
    Serial.print("\",\"sensor_id\":\"ULTRA-01\",\"sensor_type\":\"ultrasonic_distance\",\"value\":");
    Serial.print(dist, 2);
    Serial.println(",\"unit\":\"cm\",\"data_source\":\"sensor\"}");
  }

  int leakState = digitalRead(LEAK_PIN);
  if (leakState == HIGH) {
    seqNum++;
    Serial.print("{\"event_id\":\"");
    Serial.print(DEVICE_UID);
    Serial.print("-L-");
    Serial.print(seqNum);
    Serial.print("\",\"device_id\":\"");
    Serial.print(DEVICE_UID);
    Serial.println("\",\"sensor_id\":\"LEAK-01\",\"sensor_type\":\"leak_detection\",\"value\":1,\"unit\":\"bool\",\"data_source\":\"sensor\"}");
  }

  delay(15000);
}

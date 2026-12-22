"""USB Serial-to-HTTP Bridge for Arduino Uno / Nano / Mega nodes.

Usage:
    pip install pyserial httpx
    set JALRAKSHAK_DEVICE_TOKEN=jr_dev_YOUR_TOKEN
    set JALRAKSHAK_API_URL=http://localhost:8000/api/iot/telemetry
    python bridge.py COM3
"""

import json
import os
import sys
import time
import httpx
import serial


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python bridge.py <SERIAL_PORT> [BAUD_RATE]")
        sys.exit(1)

    port = sys.argv[1]
    baud = int(sys.argv[2]) if len(sys.argv) > 2 else 115200
    api_url = os.getenv("JALRAKSHAK_API_URL", "http://localhost:8000/api/iot/telemetry")
    token = os.getenv("JALRAKSHAK_DEVICE_TOKEN", "")
    if not token:
        print("ERROR: Set JALRAKSHAK_DEVICE_TOKEN environment variable first.")
        sys.exit(1)

    headers = {"Content-Type": "application/json", "X-Device-Token": token}
    print(f"Listening on {port} ({baud} baud) -> forwarding to {api_url}")

    with serial.Serial(port, baud, timeout=2) as ser, httpx.Client(timeout=10.0) as client:
        while True:
            try:
                raw = ser.readline().decode("utf-8", errors="ignore").strip()
                if not raw or not raw.startswith("{"):
                    continue
                payload = json.loads(raw)
                res = client.post(api_url, json=payload, headers=headers)
                print(f"[{res.status_code}] {res.text}")
            except KeyboardInterrupt:
                print("Bridge stopped.")
                break
            except Exception as exc:
                print(f"[WARN] {exc}")
                time.sleep(2)


if __name__ == "__main__":
    main()

"""Publish a clearly-labelled indoor demo route to the FreshChain gateway.

This is for software demonstrations when GPS cannot receive satellites indoors.
It does NOT claim to be live GPS data.  The run is named "室内演示轨迹（模拟）".
"""

from __future__ import annotations

import json
import math
import time
import urllib.request

import paho.mqtt.client as mqtt

MQTT_HOST = "127.0.0.1"
MQTT_PORT = 1884
HTTP = "http://127.0.0.1:8080"
ROUTE_NAME = "室内演示轨迹（模拟）"


def post(path: str, payload: dict) -> dict:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        HTTP + path,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as response:
        return json.loads(response.read().decode("utf-8"))


def main() -> None:
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="freshchain-demo-replay")
    client.connect(MQTT_HOST, MQTT_PORT, 30)
    client.loop_start()

    base_lat, base_lon = 29.800000, 106.400000

    # Prime the latest ST1 state so start_run sees gps_valid=1.
    client.publish("freshchain/st1/telemetry", json.dumps({
        "node": "st1",
        "gps_valid": 1,
        "latitude": base_lat,
        "longitude": base_lon,
        "speed": 0.0,
        "zone_status": "in_zone",
        "alarm": 0,
        "buzzer": 0,
        "transport_status": "ready",
        "demo_replay": True,
    }, ensure_ascii=False))
    time.sleep(0.5)

    started = post("/api/run/start", {
        "label": ROUTE_NAME,
        "route_name": ROUTE_NAME,
        "start_transport": False,
    })
    run_id = int(started["run"]["id"])
    print(f"demo run {run_id}: {ROUTE_NAME}")
    points = 24
    for i in range(points):
        angle = 2.0 * math.pi * i / points
        lat = base_lat + 0.00045 * math.sin(angle)
        lon = base_lon + 0.00065 * math.cos(angle)
        temperature = 24.0 + 1.8 * math.sin(angle * 2)
        humidity = 58.0 + 6.0 * math.cos(angle)
        lux = 180.0 + 90.0 * math.sin(angle)

        client.publish("freshchain/ia1/telemetry", json.dumps({
            "node": "ia1",
            "temperature": round(temperature, 2),
            "humidity": round(humidity, 2),
            "lux": round(lux, 2),
            "fan": 0,
            "light": 0,
            "mode": "auto",
            "environment_status": "normal",
        }, ensure_ascii=False))
        client.publish("freshchain/st1/telemetry", json.dumps({
            "node": "st1",
            "gps_valid": 1,
            "latitude": round(lat, 6),
            "longitude": round(lon, 6),
            "speed": 0.8,
            "zone_status": "in_zone",
            "alarm": 0,
            "buzzer": 0,
            "transport_status": "in_transit",
            "demo_replay": True,
        }, ensure_ascii=False))
        time.sleep(0.35)

    client.loop_stop()
    client.disconnect()
    stopped = post("/api/run/stop", {
        "run_id": run_id,
        "status": "completed",
        "end_transport": False,
    })
    print(f"demo run {run_id} completed: {stopped['run']['status']}")
    print("Refresh http://127.0.0.1:8080 and open 区域地图模式.")


if __name__ == "__main__":
    main()

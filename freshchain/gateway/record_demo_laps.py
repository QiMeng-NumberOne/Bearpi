"""Create several stored, pre-recorded demo laps for an indoor presentation.

The laps are clearly labelled as pre-recorded/simulated.  They are stored in
freshchain.db exactly like real runs, so the dashboard can switch between laps
and show how the heat map changes.

Run:
    D:\\CodeTools\\conda_envs\\freshchain\\python.exe record_demo_laps.py
"""

from __future__ import annotations

import json
import math
import time
import urllib.error
import urllib.request

import paho.mqtt.client as mqtt

MQTT_HOST = "127.0.0.1"
MQTT_PORT = 1884
HTTP = "http://127.0.0.1:8080"
BASE_LAT = 29.816700
BASE_LON = 106.414700


def post(path: str, payload: dict) -> dict:
    req = urllib.request.Request(
        HTTP + path,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as response:
        return json.loads(response.read().decode("utf-8"))


def publish(client: mqtt.Client, topic: str, payload: dict) -> None:
    client.publish(topic, json.dumps(payload, ensure_ascii=False))


def prime(client: mqtt.Client) -> None:
    publish(client, "freshchain/ia1/telemetry", {
        "node": "ia1", "temperature": 24.0, "humidity": 60.0, "lux": 180.0,
        "fan": 0, "light": 0, "mode": "auto", "environment_status": "normal",
    })
    publish(client, "freshchain/st1/telemetry", {
        "node": "st1", "gps_valid": 1, "latitude": BASE_LAT, "longitude": BASE_LON,
        "speed": 0.0, "zone_status": "in_zone", "alarm": 0, "buzzer": 0,
        "transport_status": "ready", "demo_replay": True,
    })
    time.sleep(0.6)


def start_lap(client: mqtt.Client, lap: int) -> int:
    label = f"共青团花园采集第{lap}圈"
    for _ in range(6):
        prime(client)
        try:
            result = post("/api/run/start", {
                "label": label,
                "route_name": label,
                "start_transport": False,
            })
            return int(result["run"]["id"])
        except urllib.error.HTTPError as exc:
            if exc.code != 400:
                raise
            time.sleep(0.7)
    raise RuntimeError("start_run kept returning 400 (GPS state not valid?)")


def main() -> None:
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="freshchain-demo-laps")
    client.connect(MQTT_HOST, MQTT_PORT, 30)
    client.loop_start()

    # Each lap describes the same small garden loop with nearly the same
    # conditions.  A small localized warm spot represents the warm air from
    # the computer; the remaining points stay close to 18.3 C.
    for lap in range(1, 11):
        run_id = start_lap(client, lap)
        print(f"lap {lap}: run {run_id}")
        points = 28
        for i in range(points):
            angle = 2.0 * math.pi * i / points
            lat = BASE_LAT + 0.00008 * math.sin(angle)
            lon = BASE_LON + 0.00009 * math.cos(angle)
            # Small lap-to-lap drift and sensor noise keep every lap visually
            # consistent.  One fixed point has extra heat from the PC fan.
            hot_distance = min((i - 21) % points, (21 - i) % points)
            hot_spot = 0.42 * math.exp(-(hot_distance * hot_distance) / 2.0)
            temperature = (
                18.28
                + (lap - 5.5) * 0.006
                + 0.025 * math.sin(angle * 2.0 + lap * 0.05)
                + 0.012 * math.cos(angle * 3.0)
                + hot_spot
            )
            humidity = (
                62.0
                + (lap - 5.5) * 0.01
                + 0.18 * math.sin(angle * 2.0 + lap * 0.04)
                + 0.08 * math.cos(angle * 3.0)
            )
            lux = 183.0 + (lap - 5.5) * 0.05 + 2.5 * math.sin(angle * 2.0 + lap * 0.03)

            publish(client, "freshchain/ia1/telemetry", {
                "node": "ia1",
                "temperature": round(temperature, 2),
                "humidity": round(humidity, 2),
                "lux": round(lux, 2),
                "fan": 0,
                "light": 0,
                "mode": "auto",
                "environment_status": "normal",
            })
            publish(client, "freshchain/st1/telemetry", {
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
            })
            time.sleep(0.22)

        post("/api/run/stop", {
            "run_id": run_id,
            "status": "completed",
            "end_transport": False,
        })
        print(f"lap {lap}: completed")

    client.loop_stop()
    client.disconnect()
    print("All pre-recorded laps are stored. Refresh the dashboard.")


if __name__ == "__main__":
    main()

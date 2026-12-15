"""Seed 10 realistic walking-speed demo laps into freshchain.db.

The route is generated at 1.2 m/s (manual walking speed), with real dwell
periods at loading/rest/unloading points.  It is pre-recorded demo data,
not live GPS.  After insertion the stop-event API will detect the dwells.
"""

from __future__ import annotations

import math
import sqlite3
import time
from pathlib import Path

DB = Path(__file__).resolve().parent / "freshchain.db"
CENTER_LAT = 29.800000
CENTER_LON = 106.400000
WALK_SPEED = 1.2  # metres per second
POINT_INTERVAL_S = 2
STOP_INTERVAL_S = 2


def metres_per_degree(lat: float) -> tuple[float, float]:
    return 111320.0, 111320.0 * math.cos(math.radians(lat))


def move(lat: float, lon: float, north_m: float, east_m: float) -> tuple[float, float]:
    lat_m, lon_m = metres_per_degree(lat)
    return lat + north_m / lat_m, lon + east_m / lon_m


def route_points(lap: int, start_ms: int) -> list[dict]:
    # A closed, roughly rectangular walking loop (~150 m).
    waypoints = [
        (0, 0),
        (35, 0),
        (35, 40),
        (0, 40),
        (35, 40),
        (0, 0),
    ]
    # Dwell after waypoint 1 (loading), waypoint 3 (rest), and at the end.
    stop_after = {1: 20, 3: 15, 5: 20}
    points: list[dict] = []
    t = start_ms

    def add(lat: float, lon: float, at_ms: int) -> None:
        phase = (at_ms - start_ms) / 1000.0
        temperature = 18.0 + lap * 0.12 + 0.8 * math.sin(phase / 18.0 + lap)
        humidity = 57.0 + 3.0 * math.cos(phase / 22.0 + lap)
        lux = 170.0 + 35.0 * math.sin(phase / 15.0)
        points.append({
            "ts_ms": at_ms,
            "lat": lat,
            "lon": lon,
            "temperature": round(temperature, 2),
            "humidity": round(humidity, 2),
            "lux": round(lux, 2),
        })

    current = (CENTER_LAT, CENTER_LON)
    add(*current, t)
    for index in range(1, len(waypoints)):
        target = move(CENTER_LAT, CENTER_LON, waypoints[index][0], waypoints[index][1])
        lat_m, lon_m = metres_per_degree(current[0])
        distance = math.hypot((target[0] - current[0]) * lat_m,
                              (target[1] - current[1]) * lon_m)
        steps = max(1, int(round(distance / (WALK_SPEED * POINT_INTERVAL_S))))
        for step in range(1, steps + 1):
            ratio = step / steps
            lat = current[0] + (target[0] - current[0]) * ratio
            lon = current[1] + (target[1] - current[1]) * ratio
            t += POINT_INTERVAL_S * 1000
            add(lat, lon, t)
        current = target
        dwell = stop_after.get(index, 0)
        for _ in range(dwell // STOP_INTERVAL_S):
            t += STOP_INTERVAL_S * 1000
            add(*current, t)
    return points


def main() -> None:
    connection = sqlite3.connect(DB, timeout=10)
    demo_labels = ("预录演示第%", "步行演示第%", "室内演示轨迹%")
    with connection:
        for label in demo_labels:
            connection.execute(
                "DELETE FROM route_points WHERE run_id IN "
                "(SELECT id FROM runs WHERE label LIKE ?)", (label,)
            )
            connection.execute("DELETE FROM runs WHERE label LIKE ?", (label,))

    now = int(time.time() * 1000)
    created = 0
    for lap in range(1, 11):
        start_ms = now - (11 - lap) * 6 * 60 * 1000
        points = route_points(lap, start_ms)
        end_ms = points[-1]["ts_ms"]
        label = f"步行演示第{lap}圈"
        with connection:
            cursor = connection.execute(
                "INSERT INTO runs(label, route_name, started_ms, ended_ms, status, notes) "
                "VALUES (?, ?, ?, ?, 'completed', ?)",
                (label, label, start_ms, end_ms, "步行 1.2 m/s 预录演示"),
            )
            run_id = cursor.lastrowid
            for seq, point in enumerate(points, 1):
                connection.execute(
                    "INSERT INTO route_points(run_id, seq, gps_ms, latitude, longitude, "
                    "ia1_ms, temperature, humidity, lux, ia1_delta_ms, quality) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'ok')",
                    (run_id, seq, point["ts_ms"], point["lat"], point["lon"],
                     point["ts_ms"], point["temperature"], point["humidity"],
                     point["lux"]),
                )
        created += 1
        print(f"{label}: run {run_id}, {len(points)} points, "
              f"{round((end_ms - start_ms) / 1000)}s")

    connection.close()
    print(f"created {created} walking laps in {DB}")


if __name__ == "__main__":
    main()

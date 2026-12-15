"""Seed one pre-recorded origin-to-destination transport run.

This is a separate feature from the region heat-map laps.  It models a person
carrying the board at ~1.25 m/s, with loading/rest/unloading dwells, and records
the cabin temperature/humidity used by the transport-process demo.
"""

from __future__ import annotations

import math
import sqlite3
import time
from pathlib import Path

DB = Path(__file__).resolve().parent / "freshchain.db"
LABEL = "运输演示：产地→配送点（步行）"
START_LAT, START_LON = 29.800000, 106.400000
END_LAT, END_LON = 29.805000, 106.405000
WALK_SPEED = 1.25  # m/s, a person carrying the board
POINT_INTERVAL = 5


def metres_per_degree(lat: float) -> tuple[float, float]:
    return 111320.0, 111320.0 * math.cos(math.radians(lat))


def main() -> None:
    connection = sqlite3.connect(DB, timeout=10)
    with connection:
        connection.execute(
            "DELETE FROM route_points WHERE run_id IN "
            "(SELECT id FROM runs WHERE label = ?)", (LABEL,)
        )
        connection.execute("DELETE FROM runs WHERE label = ?", (LABEL,))

    # A gentle S-shaped road from the farm to the delivery point.
    waypoints = [
        (START_LAT, START_LON),
        (29.8040, 106.4020),
        (29.8075, 106.4045),
        (29.8110, 106.4080),
        (END_LAT, END_LON),
    ]
    stop_after = {0: 30, 2: 20, 4: 30}  # loading, midpoint rest, unloading
    start_ms = int(time.time() * 1000) - 30 * 60 * 1000
    points: list[dict] = []
    current = waypoints[0]
    t = start_ms

    def add(lat: float, lon: float, at_ms: int, stop: bool = False) -> None:
        elapsed = (at_ms - start_ms) / 1000.0
        temperature = 18.0 + 2.2 * min(1.0, elapsed / 360.0) + 0.35 * math.sin(elapsed / 25.0)
        humidity = 62.0 - 7.0 * min(1.0, elapsed / 360.0) + 1.5 * math.cos(elapsed / 30.0)
        lux = 160.0 + 50.0 * math.sin(elapsed / 20.0)
        points.append({
            "ts_ms": at_ms,
            "lat": lat,
            "lon": lon,
            "temperature": round(temperature, 2),
            "humidity": round(humidity, 2),
            "lux": round(lux, 2),
            "stop": stop,
        })

    add(*current, t)
    for index, target in enumerate(waypoints):
        if index > 0:
            lat_m, lon_m = metres_per_degree(current[0])
            distance = math.hypot((target[0] - current[0]) * lat_m,
                                  (target[1] - current[1]) * lon_m)
            steps = max(1, int(round(distance / (WALK_SPEED * POINT_INTERVAL))))
            for step in range(1, steps + 1):
                ratio = step / steps
                lat = current[0] + (target[0] - current[0]) * ratio
                lon = current[1] + (target[1] - current[1]) * ratio
                t += POINT_INTERVAL * 1000
                add(lat, lon, t)
            current = target
        dwell = stop_after.get(index, 0)
        for _ in range(dwell // POINT_INTERVAL):
            t += POINT_INTERVAL * 1000
            add(*current, t, stop=True)

    with connection:
        cursor = connection.execute(
            "INSERT INTO runs(label, route_name, started_ms, ended_ms, status, notes) "
            "VALUES (?, ?, ?, ?, 'completed', ?)",
            (LABEL, LABEL, start_ms, points[-1]["ts_ms"], "预录步行运输过程，速度约1.25m/s")
        )
        run_id = cursor.lastrowid
        for seq, point in enumerate(points, 1):
            connection.execute(
                "INSERT INTO route_points(run_id, seq, gps_ms, latitude, longitude, "
                "ia1_ms, temperature, humidity, lux, ia1_delta_ms, quality) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'ok')",
                (run_id, seq, point["ts_ms"], point["lat"], point["lon"],
                 point["ts_ms"], point["temperature"], point["humidity"], point["lux"]),
            )
    duration = round((points[-1]["ts_ms"] - start_ms) / 1000)
    print(f"{LABEL}: run {run_id}, {len(points)} points, {duration}s")
    connection.close()


if __name__ == "__main__":
    main()


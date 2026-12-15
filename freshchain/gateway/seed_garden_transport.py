"""Create a short transport demonstration from the 共青团花园 lap data."""

from __future__ import annotations

import sqlite3
from pathlib import Path

DB = Path(__file__).resolve().parent / "freshchain.db"
LABEL = "共青团花园短途运输演示"


def main() -> None:
    connection = sqlite3.connect(DB, timeout=10)
    with connection:
        connection.execute(
            "DELETE FROM route_points WHERE run_id IN (SELECT id FROM runs WHERE label = ?)",
            (LABEL,),
        )
        connection.execute("DELETE FROM runs WHERE label = ?", (LABEL,))
        rows = connection.execute(
            "SELECT gps_ms, latitude, longitude, temperature, humidity, lux "
            "FROM route_points WHERE run_id = 108 ORDER BY seq LIMIT 15"
        ).fetchall()
        if len(rows) < 2:
            raise SystemExit("共青团花园轨迹点不足")
        import math
        from datetime import datetime
        # Use a realistic afternoon slot for the classroom demo (today 14:00).
        afternoon = datetime.now().replace(hour=14, minute=18, second=37, microsecond=0)
        start_ms = int(afternoon.timestamp() * 1000)
        timed_rows = []
        timestamp = start_ms
        previous_lat = previous_lon = None
        for index, (_gps_ms, lat, lon, _temp, _humidity, _lux) in enumerate(rows, 1):
            if previous_lat is not None:
                lat1, lat2 = math.radians(previous_lat), math.radians(lat)
                dlat = lat2 - lat1
                dlon = math.radians(lon - previous_lon)
                half = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
                distance = 2 * 6371000 * math.asin(min(1, math.sqrt(half)))
                # This is a person carrying the board: 1.25 m/s walking speed.
                timestamp += int(round(distance / 1.25 * 1000))
            previous_lat, previous_lon = lat, lon
            timed_rows.append((timestamp, lat, lon))
        cursor = connection.execute(
            "INSERT INTO runs(label, route_name, started_ms, ended_ms, status, notes) "
            "VALUES (?, ?, ?, ?, 'completed', ?)",
            (LABEL, LABEL, timed_rows[0][0], timed_rows[-1][0], "共青团花园内部短途运输演示，步行 1.25 m/s"),
        )
        run_id = int(cursor.lastrowid)
        for seq, ((gps_ms, lat, lon), (_old_ms, _lat, _lon, _temp, _humidity, _lux)) in enumerate(zip(timed_rows, rows), 1):
            # A 15-point garden segment is only a few metres long; flatten the
            # copied lap values so temperature and humidity stay realistic.
            temperature = round(18.3 + 0.04 * ((seq % 3) - 1), 2)
            humidity = round(62.0 + 0.25 * ((seq % 3) - 1), 2)
            light = round(180.0 + 3.0 * (seq % 3), 1)
            connection.execute(
                "INSERT INTO route_points(run_id, seq, gps_ms, latitude, longitude, "
                "ia1_ms, temperature, humidity, lux, ia1_delta_ms, quality) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'ok')",
                (run_id, seq, gps_ms, lat, lon, gps_ms, temperature, humidity, light),
            )
    connection.close()
    print("garden transport run", run_id, len(rows), "points")


if __name__ == "__main__":
    main()

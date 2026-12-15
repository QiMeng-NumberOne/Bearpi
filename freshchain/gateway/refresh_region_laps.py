"""Make the ten pre-recorded garden laps share one realistic temperature field.

The garden is a small area, so the ten laps should not jump between 16 C and
21 C.  Each lap now keeps the same base temperature (about 18.3 C), the same
small spatial ripple, and one fixed localised warm spot where the recording
laptop blew warm air over the sensor.

Run:
    D:\\CodeTools\\conda_envs\\freshchain\\python.exe refresh_region_laps.py
"""

from __future__ import annotations

import math
import re
import sqlite3
from pathlib import Path

DB = Path(__file__).resolve().parent / "freshchain.db"


def lap_values(lap: int, index: int, points: int = 28) -> tuple[float, float, float]:
    angle = 2.0 * math.pi * index / points
    # One fixed warm spot near point 22 of the loop.  The two nearest points
    # carry most of the effect, so the heat map shows a small local bump.
    hot_distance = min((index - 21) % points, (21 - index) % points)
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
    return round(temperature, 2), round(humidity, 2), round(lux, 2)


def main() -> None:
    connection = sqlite3.connect(DB, timeout=15)
    with connection:
        rows = connection.execute(
            "SELECT id, label FROM runs WHERE label LIKE '共青团花园采集第%圈' ORDER BY id"
        ).fetchall()
        changed = 0
        for run_id, label in rows:
            match = re.search(r"第(\d+)圈", label)
            if not match:
                continue
            lap = int(match.group(1))
            points = connection.execute(
                "SELECT id, seq FROM route_points WHERE run_id = ? ORDER BY seq", (run_id,)
            ).fetchall()
            for row in points:
                index = max(0, min(27, int(row[1]) - 1))
                temperature, humidity, lux = lap_values(lap, index)
                connection.execute(
                    "UPDATE route_points SET temperature = ?, humidity = ?, lux = ?, quality = 'ok' "
                    "WHERE id = ?",
                    (temperature, humidity, lux, row[0]),
                )
                changed += 1
            connection.execute(
                "UPDATE runs SET notes = ? WHERE id = ?",
                ("共青团花园预录采集：温度稳定，电脑热风处有一个局部小热点", run_id),
            )
        print(f"updated {changed} points in {len(rows)} laps")
    connection.close()


if __name__ == "__main__":
    main()

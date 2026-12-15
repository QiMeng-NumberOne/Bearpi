"""Seed three transport tasks for the closed-loop demo.

A = pending departure (no route points)
B = in transit (copy of the completed walking route, for playback)
C = completed (the existing transport run used by the quality report)
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

DB = Path(__file__).resolve().parent / "freshchain.db"


def main() -> None:
    connection = sqlite3.connect(DB, timeout=10)
    with connection:
        # The existing completed walking run becomes task C.
        connection.execute(
            "UPDATE runs SET label = ?, route_name = ? WHERE id = 51",
            ("运输任务C（已完成）", "运输任务C（已完成）"),
        )
        # Remove old task rows, but keep region laps.
        connection.execute(
            "DELETE FROM route_points WHERE run_id IN "
            "(SELECT id FROM runs WHERE label IN ('运输任务A（待发车）', '运输任务B（运输中）'))"
        )
        connection.execute(
            "DELETE FROM runs WHERE label IN ('运输任务A（待发车）', '运输任务B（运输中）')"
        )

        base = connection.execute(
            "SELECT started_ms, ended_ms FROM runs WHERE id = 51"
        ).fetchone()
        started_ms, ended_ms = base
        cursor = connection.execute(
            "INSERT INTO runs(label, route_name, started_ms, ended_ms, status, notes) "
            "VALUES (?, ?, ?, ?, 'completed', ?)",
            ("运输任务A（待发车）", "运输任务A（待发车）", started_ms, None,
             "演示：车辆尚未发车")
        )
        print("task A pending: run", cursor.lastrowid)

        cursor = connection.execute(
            "INSERT INTO runs(label, route_name, started_ms, ended_ms, status, notes) "
            "VALUES (?, ?, ?, ?, 'active', ?)",
            ("运输任务B（运输中）", "运输任务B（运输中）", started_ms, None,
             "演示：车辆正在运输")
        )
        in_transit_id = cursor.lastrowid
        connection.execute(
            "INSERT INTO route_points(run_id, seq, gps_ms, latitude, longitude, ia1_ms, "
            "temperature, humidity, lux, ia1_delta_ms, quality) "
            "SELECT ?, seq, gps_ms, latitude, longitude, ia1_ms, temperature, humidity, "
            "lux, ia1_delta_ms, quality FROM route_points WHERE run_id = 51",
            (in_transit_id,),
        )
        print("task B in transit: run", in_transit_id)

    connection.close()


if __name__ == "__main__":
    main()

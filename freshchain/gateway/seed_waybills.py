"""Create business waybills for the five campus routes and the completed task."""

from __future__ import annotations

import sqlite3
import time
from pathlib import Path

DB = Path(__file__).resolve().parent / "freshchain.db"

ROWS = [
    (52, "FC20261214-001", "鲜运叶菜", 110, "竹园", "周师傅", "13800000006", "待发车"),
    (53, "FC20261214-002", "鲜运叶菜", 115, "竹园", "陈师傅", "13800000007", "运输中"),
    (51, "FC20261214-003", "鲜运叶菜", 120, "竹园", "张师傅", "13800000001", "已完成"),
    (74, "FC20261214-004", "鲜运叶菜", 120, "竹园", "张师傅", "13800000001", "待发车"),
    (75, "FC20261214-005", "番茄", 85, "梅园", "李师傅", "13800000002", "待发车"),
    (76, "FC20261214-006", "黄瓜", 90, "楠园", "王师傅", "13800000003", "待发车"),
    (77, "FC20261214-007", "草莓", 60, "桃园", "赵师傅", "13800000004", "待发车"),
    (78, "FC20261214-008", "生菜", 75, "李园", "陈师傅", "13800000005", "待发车"),
]


def main() -> None:
    now = int(time.time() * 1000)
    connection = sqlite3.connect(DB, timeout=10)
    with connection:
        connection.execute(
            """CREATE TABLE IF NOT EXISTS waybills (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                run_id INTEGER UNIQUE,
                waybill_no TEXT NOT NULL UNIQUE,
                produce TEXT,
                weight_kg REAL,
                origin TEXT,
                destination TEXT,
                driver TEXT,
                phone TEXT,
                plan_depart_ms INTEGER,
                plan_arrival_ms INTEGER,
                status TEXT NOT NULL DEFAULT '待发车',
                started_ms INTEGER,
                created_ms INTEGER NOT NULL,
                FOREIGN KEY(run_id) REFERENCES runs(id)
            )"""
        )
        columns = {row[1] for row in connection.execute("PRAGMA table_info(waybills)")}
        if "started_ms" not in columns:
            connection.execute("ALTER TABLE waybills ADD COLUMN started_ms INTEGER")
        connection.execute("DELETE FROM waybills")
        for run_id, number, produce, weight, destination, driver, phone, status in ROWS:
            origin = "楠园二食堂" if run_id in {52, 74, 75, 76, 77, 78} else "鲜运集散中心"
            connection.execute(
                "INSERT INTO waybills(run_id, waybill_no, produce, weight_kg, origin, "
                "destination, driver, phone, plan_depart_ms, plan_arrival_ms, status, created_ms) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (run_id, number, produce, weight, origin, destination,
                 driver, phone, now - 20 * 60 * 1000, now + 40 * 60 * 1000, status, now),
            )
    connection.close()


if __name__ == "__main__":
    main()

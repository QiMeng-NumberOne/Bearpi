"""Rebuild campus shuttle routes with AMap geocoded destinations and road geometry."""

from __future__ import annotations

import json
import math
import sqlite3
import time
import urllib.parse
import urllib.request
from pathlib import Path

DB = Path(__file__).resolve().parent / "freshchain.db"
AMAP_KEY = "16d33007688d67267f7369c97e1fb556"
BASE_MS = int(time.time() * 1000) - 60 * 60 * 1000

# WGS-84 coordinates for the common origin and the five SWU garden destinations.
ORIGIN_WGS = (106.416156, 29.819195)  # 楠园二食堂
DEST_WGS = {
    "校园1路（竹园）": (106.411870, 29.819118),
    "校园2路（梅园）": (106.418155, 29.826563),
    "校园3路（楠园）": (106.414979, 29.820072),
    "校园4路（桃园）": (106.423784, 29.830036),
    "校园5路（李园）": (106.421735, 29.823808),
}
ROUTE_META = [
    ("校园1路（竹园）", 18.2, 62.0),
    ("校园2路（梅园）", 19.1, 57.0),
    ("校园3路（楠园）", 17.6, 66.0),
    ("校园4路（桃园）", 20.0, 54.0),
    ("校园5路（李园）", 18.8, 60.0),
]


def wgs84_to_gcj02(lng: float, lat: float) -> tuple[float, float]:
    a, ee = 6378245.0, 0.00669342162296594323
    if lng < 72.004 or lng > 137.8347 or lat < 0.8293 or lat > 55.8271:
        return lng, lat
    def tlat(x: float, y: float) -> float:
        r = -100.0 + 2.0*x + 3.0*y + 0.2*y*y + 0.1*x*y + 0.2*math.sqrt(abs(x))
        r += (20.0*math.sin(6.0*x*math.pi) + 20.0*math.sin(2.0*x*math.pi))*2.0/3.0
        r += (20.0*math.sin(y*math.pi) + 40.0*math.sin(y/3.0*math.pi))*2.0/3.0
        r += (160.0*math.sin(y/12.0*math.pi) + 320.0*math.sin(y*math.pi/30.0))*2.0/3.0
        return r
    def tlon(x: float, y: float) -> float:
        r = 300.0 + x + 2.0*y + 0.1*x*x + 0.1*x*y + 0.1*math.sqrt(abs(x))
        r += (20.0*math.sin(6.0*x*math.pi) + 20.0*math.sin(2.0*x*math.pi))*2.0/3.0
        r += (20.0*math.sin(x*math.pi) + 40.0*math.sin(x/3.0*math.pi))*2.0/3.0
        r += (150.0*math.sin(x/12.0*math.pi) + 300.0*math.sin(x/30.0*math.pi))*2.0/3.0
        return r
    dlat = tlat(lng - 105.0, lat - 35.0)
    dlon = tlon(lng - 105.0, lat - 35.0)
    rad = lat / 180.0 * math.pi
    magic = 1.0 - ee * math.sin(rad) ** 2
    sqrt_magic = math.sqrt(magic)
    dlat = (dlat * 180.0) / ((a * (1.0 - ee)) / (magic * sqrt_magic) * math.pi)
    dlon = (dlon * 180.0) / (a / sqrt_magic * math.cos(rad) * math.pi)
    return lng + dlon, lat + dlat


def gcj02_to_wgs84(lng: float, lat: float) -> tuple[float, float]:
    """Reverse the offset with a short fixed-point iteration."""
    wgs_lng, wgs_lat = lng, lat
    for _ in range(3):
        gcj_lng, gcj_lat = wgs84_to_gcj02(wgs_lng, wgs_lat)
        wgs_lng -= gcj_lng - lng
        wgs_lat -= gcj_lat - lat
    return wgs_lng, wgs_lat


def request_json(url: str) -> dict:
    request = urllib.request.Request(url, headers={"User-Agent": "FreshChain course demo"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response)


def amap_driving(origin_wgs: tuple[float, float], dest_wgs: tuple[float, float]) -> list[tuple[float, float]]:
    origin_gcj = wgs84_to_gcj02(*origin_wgs)
    dest_gcj = wgs84_to_gcj02(*dest_wgs)
    query = urllib.parse.urlencode({
        "origin": f"{origin_gcj[0]:.6f},{origin_gcj[1]:.6f}",
        "destination": f"{dest_gcj[0]:.6f},{dest_gcj[1]:.6f}",
        "extensions": "base",
        "key": AMAP_KEY,
    })
    payload = request_json("https://restapi.amap.com/v3/direction/driving?" + query)
    if payload.get("status") != "1":
        raise RuntimeError(f"{payload.get('info')} ({payload.get('infocode')})")
    points = []
    for step in payload["route"]["paths"][0]["steps"]:
        for pair in (step.get("polyline") or "").split(";"):
            if not pair:
                continue
            lng, lat = (float(value) for value in pair.split(","))
            points.append(gcj02_to_wgs84(lng, lat))
    if not points:
        raise RuntimeError("empty AMap route")
    points.insert(0, origin_wgs)
    return points


def main() -> None:
    connection = sqlite3.connect(DB, timeout=10)
    for route_index, (label, base_temp, base_humidity) in enumerate(ROUTE_META):
        path = amap_driving(ORIGIN_WGS, DEST_WGS[label])
        points = []
        t = BASE_MS + route_index * 300_000
        for lat, lng in ((lat, lng) for lng, lat in path):
            t += 5000
            phase = (t - BASE_MS) / 1000.0
            points.append({
                "ts_ms": t, "lon": lng, "lat": lat,
                "temperature": round(base_temp + 0.7 * math.sin(phase / 20 + route_index), 2),
                "humidity": round(base_humidity + 3 * math.cos(phase / 25 + route_index), 2),
                "lux": round(180 + 40 * math.sin(phase / 18), 1),
            })
        with connection:
            row = connection.execute("SELECT id FROM runs WHERE label = ?", (label,)).fetchone()
            if row:
                run_id = int(row[0])
                connection.execute(
                    "UPDATE runs SET route_name=?, started_ms=?, ended_ms=?, status='completed', notes=? WHERE id=?",
                    (label, points[0]["ts_ms"], points[-1]["ts_ms"], "高德地理编码 + 高德驾车路径", run_id),
                )
                connection.execute("DELETE FROM route_points WHERE run_id=?", (run_id,))
            else:
                cursor = connection.execute(
                    "INSERT INTO runs(label, route_name, started_ms, ended_ms, status, notes) "
                    "VALUES (?, ?, ?, ?, 'completed', ?)",
                    (label, label, points[0]["ts_ms"], points[-1]["ts_ms"], "高德地理编码 + 高德驾车路径"),
                )
                run_id = int(cursor.lastrowid)
            for seq, point in enumerate(points, 1):
                connection.execute(
                    "INSERT INTO route_points(run_id, seq, gps_ms, latitude, longitude, "
                    "ia1_ms, temperature, humidity, lux, ia1_delta_ms, quality) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'ok')",
                    (run_id, seq, point["ts_ms"], point["lat"], point["lon"],
                     point["ts_ms"], point["temperature"], point["humidity"], point["lux"]),
                )
        print(label, "run", run_id, len(points), "points")
    connection.close()


if __name__ == "__main__":
    main()

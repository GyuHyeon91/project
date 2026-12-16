"""SQLite 저장소 (즐겨찾기 목적지).

GPS 원본 좌표를 저장하지 않는다는 PRD 원칙에 따라,
즐겨찾기는 사용자가 명시적으로 저장한 목적지만 보관합니다.
"""
from __future__ import annotations

import sqlite3
from datetime import datetime
from pathlib import Path

from . import config


def _db_path() -> Path:
    raw = config.get("FAVORITES_DB_PATH") or config.get("DATABASE_URL")
    if raw:
        raw = raw.strip()
        if raw.startswith("sqlite:///"):
            raw = raw[len("sqlite:///"):]
        if raw and raw != ":memory:":
            return Path(raw)
    return Path(__file__).resolve().parents[1] / "favorites.db"


def _connect() -> sqlite3.Connection:
    path = _db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS favorites (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            label TEXT NOT NULL,
            lat REAL,
            lng REAL,
            station TEXT,
            created_at TEXT NOT NULL
        )
        """
    )
    return conn


def add_favorite(label: str, lat: float | None, lng: float | None, station: str | None) -> dict:
    conn = _connect()
    try:
        cur = conn.execute(
            "INSERT INTO favorites (label, lat, lng, station, created_at) VALUES (?, ?, ?, ?, ?)",
            (label, lat, lng, station, datetime.now().astimezone().isoformat()),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM favorites WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)
    finally:
        conn.close()


def list_favorites() -> list[dict]:
    conn = _connect()
    try:
        rows = conn.execute("SELECT * FROM favorites ORDER BY id").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def delete_favorite(favorite_id: int) -> bool:
    conn = _connect()
    try:
        cur = conn.execute("DELETE FROM favorites WHERE id = ?", (favorite_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()

"""Accès SQLite : un fichier, chemin donné par DATABASE_PATH (défaut : data.db)."""

from __future__ import annotations

import os
import sqlite3
from dataclasses import dataclass


@dataclass(frozen=True)
class BestScore:
    wpm: int
    accuracy: int
    pseudo: str


def connect() -> sqlite3.Connection:
    connection = sqlite3.connect(os.environ.get("DATABASE_PATH", "data.db"))
    connection.row_factory = sqlite3.Row
    init_schema(connection)
    return connection


def init_schema(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS stage_scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            stage_id INTEGER NOT NULL,
            pseudo TEXT NOT NULL,
            wpm INTEGER NOT NULL,
            accuracy INTEGER NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    connection.commit()


def get_best_stage_scores(connection: sqlite3.Connection) -> dict[int, BestScore]:
    rows = connection.execute(
        """
        SELECT stage_id, pseudo, wpm, accuracy
        FROM stage_scores
        ORDER BY stage_id ASC, wpm DESC, accuracy DESC, id ASC
        """
    ).fetchall()
    best: dict[int, BestScore] = {}
    for row in rows:
        stage_id = int(row["stage_id"])
        if stage_id not in best:
            best[stage_id] = BestScore(
                wpm=int(row["wpm"]),
                accuracy=int(row["accuracy"]),
                pseudo=str(row["pseudo"]),
            )
    return best


def record_stage_score(
    connection: sqlite3.Connection,
    stage_id: int,
    pseudo: str,
    wpm: int,
    accuracy: int,
) -> tuple[bool, int]:
    row = connection.execute(
        "SELECT MAX(wpm) AS max_wpm FROM stage_scores WHERE stage_id = ?",
        (stage_id,),
    ).fetchone()
    previous_best: int | None = int(row["max_wpm"]) if row and row["max_wpm"] is not None else None
    connection.execute(
        "INSERT INTO stage_scores (stage_id, pseudo, wpm, accuracy) VALUES (?, ?, ?, ?)",
        (stage_id, pseudo, wpm, accuracy),
    )
    connection.commit()
    is_new_record = previous_best is None or wpm > previous_best
    best_wpm = wpm if previous_best is None or wpm > previous_best else previous_best
    return is_new_record, best_wpm

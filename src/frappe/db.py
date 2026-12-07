"""Accès SQLite : un fichier, chemin donné par DATABASE_PATH (défaut : data.db)."""

from __future__ import annotations

import os
import sqlite3
from dataclasses import dataclass

from frappe.rooms import Participant, RoomState


@dataclass(frozen=True)
class BestScore:
    wpm: int
    accuracy: int
    pseudo: str


def connect() -> sqlite3.Connection:
    connection = sqlite3.connect(os.environ.get("DATABASE_PATH", "data.db"))
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    init_schema(connection)
    return connection


def init_schema(connection: sqlite3.Connection) -> None:
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS stage_scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            stage_id INTEGER NOT NULL,
            pseudo TEXT NOT NULL,
            wpm INTEGER NOT NULL,
            accuracy INTEGER NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS solo_scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            duration INTEGER NOT NULL,
            punctuation INTEGER NOT NULL,
            pseudo TEXT NOT NULL,
            wpm INTEGER NOT NULL,
            accuracy INTEGER NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS rooms (
            code TEXT PRIMARY KEY,
            status TEXT NOT NULL,
            text TEXT NOT NULL,
            round_number INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS room_participants (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            room_code TEXT NOT NULL,
            pseudo TEXT NOT NULL,
            token TEXT NOT NULL UNIQUE,
            is_host INTEGER NOT NULL DEFAULT 0,
            color TEXT NOT NULL,
            cursor INTEGER NOT NULL DEFAULT 0,
            wpm INTEGER NOT NULL DEFAULT 0,
            accuracy INTEGER NOT NULL DEFAULT 100,
            finished_seconds REAL,
            FOREIGN KEY (room_code) REFERENCES rooms(code) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS room_results (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            room_code TEXT NOT NULL,
            round_number INTEGER NOT NULL,
            rank INTEGER NOT NULL,
            pseudo TEXT NOT NULL,
            wpm INTEGER NOT NULL,
            accuracy INTEGER NOT NULL,
            finished_seconds REAL NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (room_code) REFERENCES rooms(code) ON DELETE CASCADE
        );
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


def get_best_solo_score(
    connection: sqlite3.Connection,
    duration: int,
    punctuation: bool,
) -> BestScore | None:
    row = connection.execute(
        """
        SELECT pseudo, wpm, accuracy
        FROM solo_scores
        WHERE duration = ? AND punctuation = ?
        ORDER BY wpm DESC, accuracy DESC, id ASC
        LIMIT 1
        """,
        (duration, 1 if punctuation else 0),
    ).fetchone()
    if row is None:
        return None
    return BestScore(
        wpm=int(row["wpm"]),
        accuracy=int(row["accuracy"]),
        pseudo=str(row["pseudo"]),
    )


def record_solo_score(
    connection: sqlite3.Connection,
    duration: int,
    punctuation: bool,
    pseudo: str,
    wpm: int,
    accuracy: int,
) -> tuple[bool, int]:
    punct_int = 1 if punctuation else 0
    row = connection.execute(
        "SELECT MAX(wpm) AS max_wpm FROM solo_scores WHERE duration = ? AND punctuation = ?",
        (duration, punct_int),
    ).fetchone()
    previous_best: int | None = int(row["max_wpm"]) if row and row["max_wpm"] is not None else None
    connection.execute(
        """
        INSERT INTO solo_scores (duration, punctuation, pseudo, wpm, accuracy)
        VALUES (?, ?, ?, ?, ?)
        """,
        (duration, punct_int, pseudo, wpm, accuracy),
    )
    connection.commit()
    is_new_record = previous_best is None or wpm > previous_best
    best_wpm = wpm if previous_best is None or wpm > previous_best else previous_best
    return is_new_record, best_wpm


def save_room(connection: sqlite3.Connection, room: RoomState) -> None:
    with connection:
        connection.execute(
            """
            INSERT INTO rooms (code, status, text, round_number)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(code) DO UPDATE SET
                status = excluded.status,
                text = excluded.text,
                round_number = excluded.round_number
            """,
            (room.code, room.status, room.text, room.round_number),
        )
        connection.execute("DELETE FROM room_participants WHERE room_code = ?", (room.code,))
        for participant in room.participants:
            connection.execute(
                """
                INSERT INTO room_participants (
                    room_code, pseudo, token, is_host, color,
                    cursor, wpm, accuracy, finished_seconds
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    room.code,
                    participant.pseudo,
                    participant.token,
                    1 if participant.is_host else 0,
                    participant.color,
                    participant.cursor,
                    participant.wpm,
                    participant.accuracy,
                    participant.finished_seconds,
                ),
            )


def load_room(connection: sqlite3.Connection, code: str) -> RoomState | None:
    room_row = connection.execute(
        "SELECT code, status, text, round_number FROM rooms WHERE code = ?",
        (code,),
    ).fetchone()
    if room_row is None:
        return None
    participant_rows = connection.execute(
        """
        SELECT pseudo, token, is_host, color, cursor, wpm, accuracy, finished_seconds
        FROM room_participants
        WHERE room_code = ?
        ORDER BY id ASC
        """,
        (code,),
    ).fetchall()
    participants = [
        Participant(
            pseudo=str(row["pseudo"]),
            token=str(row["token"]),
            is_host=bool(row["is_host"]),
            color=str(row["color"]),
            cursor=int(row["cursor"]),
            wpm=int(row["wpm"]),
            accuracy=int(row["accuracy"]),
            finished_seconds=(
                float(row["finished_seconds"]) if row["finished_seconds"] is not None else None
            ),
        )
        for row in participant_rows
    ]
    return RoomState(
        code=str(room_row["code"]),
        status=str(room_row["status"]),
        text=str(room_row["text"]),
        round_number=int(room_row["round_number"]),
        participants=participants,
    )


def save_room_results(
    connection: sqlite3.Connection,
    room: RoomState,
    podium: list[dict[str, object]],
) -> None:
    with connection:
        connection.execute(
            "DELETE FROM room_results WHERE room_code = ? AND round_number = ?",
            (room.code, room.round_number),
        )
        for entry in podium:
            finished_raw = entry["finished_seconds"]
            if not isinstance(finished_raw, (int, float)):
                continue
            rank_raw = entry["rank"]
            wpm_raw = entry["wpm"]
            acc_raw = entry["accuracy"]
            if not isinstance(rank_raw, int) or not isinstance(wpm_raw, int):
                continue
            if not isinstance(acc_raw, int):
                continue
            connection.execute(
                """
                INSERT INTO room_results (
                    room_code, round_number, rank, pseudo, wpm, accuracy, finished_seconds
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    room.code,
                    room.round_number,
                    rank_raw,
                    str(entry["pseudo"]),
                    wpm_raw,
                    acc_raw,
                    float(finished_raw),
                ),
            )

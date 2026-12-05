"""Application FastAPI : /health, routes API et front construit (web/dist) sur la même origine."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Header, HTTPException, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, StrictFloat, StrictInt, StrictStr

from frappe import db, rooms, typing_engine

WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"

app = FastAPI(title="frappe")


class ScoreRequest(BaseModel):
    pseudo: StrictStr
    wpm: StrictInt
    accuracy: StrictInt


class PseudoRequest(BaseModel):
    pseudo: StrictStr


class FinishRequest(BaseModel):
    wpm: StrictInt
    accuracy: StrictInt
    elapsed_seconds: StrictInt | StrictFloat


def _raise_room_http_error(exc: rooms.RoomError) -> None:
    if isinstance(exc, rooms.RoomNotFoundError):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    if isinstance(exc, rooms.RoomValidationError):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    if isinstance(exc, rooms.RoomAuthError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    if isinstance(exc, rooms.RoomForbiddenError):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    if isinstance(exc, rooms.RoomConflictError):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/stages")
def list_stages_endpoint() -> dict[str, list[dict[str, object]]]:
    with db.connect() as conn:
        best_scores = db.get_best_stage_scores(conn)
    payload: list[dict[str, object]] = []
    for stage in typing_engine.list_stages():
        best = best_scores.get(stage.id)
        payload.append(
            {
                "id": stage.id,
                "title": stage.title,
                "subtitle": stage.subtitle,
                "min_wpm": stage.min_wpm,
                "min_accuracy": stage.min_accuracy,
                "text": stage.text,
                "best_score": (
                    {"wpm": best.wpm, "accuracy": best.accuracy, "pseudo": best.pseudo}
                    if best is not None
                    else None
                ),
            }
        )
    return {"stages": payload}


@app.post("/api/stages/{stage_id}/scores", status_code=status.HTTP_201_CREATED)
def submit_stage_score(stage_id: int, body: ScoreRequest) -> dict[str, object]:
    try:
        stage, cleaned_pseudo = typing_engine.validate_score_payload(
            stage_id=stage_id,
            pseudo=body.pseudo,
            wpm=body.wpm,
            accuracy=body.accuracy,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    with db.connect() as conn:
        is_new_record, best_wpm = db.record_stage_score(
            conn,
            stage_id=stage.id,
            pseudo=cleaned_pseudo,
            wpm=body.wpm,
            accuracy=body.accuracy,
        )
    return {
        "stage_id": stage.id,
        "pseudo": cleaned_pseudo,
        "wpm": body.wpm,
        "accuracy": body.accuracy,
        "is_new_record": is_new_record,
        "best_wpm": best_wpm,
    }


@app.post("/api/rooms", status_code=status.HTTP_201_CREATED)
def create_room_endpoint(body: PseudoRequest) -> dict[str, object]:
    with db.connect() as conn:
        try:
            code = rooms.generate_room_code()
            while db.load_room(conn, code) is not None:
                code = rooms.generate_room_code()
            room, host = rooms.create_room(body.pseudo, code=code)
        except rooms.RoomError as exc:
            _raise_room_http_error(exc)
        db.save_room(conn, room)
    return {
        "code": room.code,
        "player_token": host.token,
        "room": rooms.public_room_dict(room),
    }


@app.get("/api/rooms/{code}")
def get_room_endpoint(code: str) -> dict[str, object]:
    try:
        normalized = rooms.normalize_code(code)
    except rooms.RoomError as exc:
        _raise_room_http_error(exc)
    with db.connect() as conn:
        room = db.load_room(conn, normalized)
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Salon introuvable")
    return rooms.public_room_dict(room)


@app.post("/api/rooms/{code}/join", status_code=status.HTTP_201_CREATED)
def join_room_endpoint(code: str, body: PseudoRequest) -> dict[str, object]:
    try:
        normalized = rooms.normalize_code(code)
    except rooms.RoomError as exc:
        _raise_room_http_error(exc)
    with db.connect() as conn:
        room = db.load_room(conn, normalized)
        if room is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Salon introuvable")
        try:
            participant = rooms.join_room(room, body.pseudo)
        except rooms.RoomError as exc:
            _raise_room_http_error(exc)
        db.save_room(conn, room)
    return {
        "code": room.code,
        "player_token": participant.token,
        "room": rooms.public_room_dict(room),
    }


@app.post("/api/rooms/{code}/start")
def start_room_endpoint(
    code: str,
    x_player_token: str | None = Header(default=None, alias="X-Player-Token"),
) -> dict[str, object]:
    try:
        normalized = rooms.normalize_code(code)
    except rooms.RoomError as exc:
        _raise_room_http_error(exc)
    with db.connect() as conn:
        room = db.load_room(conn, normalized)
        if room is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Salon introuvable")
        try:
            rooms.start_room(room, x_player_token)
        except rooms.RoomError as exc:
            _raise_room_http_error(exc)
        db.save_room(conn, room)
    return rooms.public_room_dict(room)


@app.post("/api/rooms/{code}/finish")
def finish_room_endpoint(
    code: str,
    body: FinishRequest,
    x_player_token: str | None = Header(default=None, alias="X-Player-Token"),
) -> dict[str, object]:
    try:
        normalized = rooms.normalize_code(code)
    except rooms.RoomError as exc:
        _raise_room_http_error(exc)
    with db.connect() as conn:
        room = db.load_room(conn, normalized)
        if room is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Salon introuvable")
        try:
            rooms.finish_participant(
                room,
                x_player_token,
                wpm=body.wpm,
                accuracy=body.accuracy,
                elapsed_seconds=float(body.elapsed_seconds),
            )
        except rooms.RoomError as exc:
            _raise_room_http_error(exc)
        db.save_room(conn, room)
        if room.status == "finished":
            db.save_room_results(conn, room, rooms.compute_podium(room))
    return rooms.public_room_dict(room)


@app.post("/api/rooms/{code}/restart")
def restart_room_endpoint(
    code: str,
    x_player_token: str | None = Header(default=None, alias="X-Player-Token"),
) -> dict[str, object]:
    try:
        normalized = rooms.normalize_code(code)
    except rooms.RoomError as exc:
        _raise_room_http_error(exc)
    with db.connect() as conn:
        room = db.load_room(conn, normalized)
        if room is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Salon introuvable")
        try:
            rooms.restart_room(room, x_player_token)
        except rooms.RoomError as exc:
            _raise_room_http_error(exc)
        db.save_room(conn, room)
    return rooms.public_room_dict(room)


# Le front en dernier : les routes /api/* et /health restent prioritaires.
if WEB_DIST.is_dir():

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> FileResponse:
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Route introuvable")
        dist_root = WEB_DIST.resolve()
        candidate = (dist_root / full_path).resolve()
        if full_path and candidate.is_relative_to(dist_root) and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(dist_root / "index.html")

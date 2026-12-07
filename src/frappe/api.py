"""Application FastAPI : /health, routes API, WebSocket temps réel et front (web/dist)."""

from __future__ import annotations

import asyncio
import contextlib
import os
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, StrictBool, StrictFloat, StrictInt, StrictStr

from frappe import db, rooms, typing_engine

WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"

app = FastAPI(title="frappe")


class RoomConnectionManager:
    """Gestionnaire en mémoire des connexions WebSocket par code de salon.

    Chaque connexion dispose de sa propre file bornée associée à sa boucle
    d'événements, ce qui évite tout blocage inter-clients et supporte les
    boucles multiples des tests Starlette.
    """

    def __init__(self) -> None:
        self._rooms: dict[
            str,
            dict[WebSocket, tuple[asyncio.AbstractEventLoop, asyncio.Queue[dict[str, object]]]],
        ] = {}

    def connect(
        self,
        code: str,
        websocket: WebSocket,
    ) -> asyncio.Queue[dict[str, object]]:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[dict[str, object]] = asyncio.Queue(maxsize=64)
        self._rooms.setdefault(code, {})[websocket] = (loop, queue)
        return queue

    def disconnect(self, code: str, websocket: WebSocket) -> None:
        connections = self._rooms.get(code)
        if connections is None:
            return
        connections.pop(websocket, None)
        if not connections:
            self._rooms.pop(code, None)

    def has_connections(self, code: str) -> bool:
        return bool(self._rooms.get(code))

    async def broadcast(
        self,
        code: str,
        payload: dict[str, object],
        exclude: WebSocket | None = None,
    ) -> None:
        current_loop = asyncio.get_running_loop()
        connections = list(self._rooms.get(code, {}).items())
        stale: list[WebSocket] = []
        for ws, (target_loop, queue) in connections:
            if ws is exclude:
                continue
            if target_loop.is_closed():
                stale.append(ws)
                continue
            if target_loop is current_loop:
                try:
                    queue.put_nowait(payload)
                except asyncio.QueueFull:
                    stale.append(ws)
            else:
                target_loop.call_soon_threadsafe(self._enqueue_nowait, code, ws, queue, payload)
        for ws in stale:
            self.disconnect(code, ws)

    def _enqueue_nowait(
        self,
        code: str,
        websocket: WebSocket,
        queue: asyncio.Queue[dict[str, object]],
        payload: dict[str, object],
    ) -> None:
        try:
            queue.put_nowait(payload)
        except asyncio.QueueFull:
            self.disconnect(code, websocket)


ws_manager = RoomConnectionManager()


def _countdown_step_seconds() -> float:
    raw = os.environ.get("FRAPPE_COUNTDOWN_STEP_SECONDS", "1.0")
    try:
        value = float(raw)
    except ValueError:
        return 1.0
    return max(0.0, min(value, 5.0))


class ScoreRequest(BaseModel):
    pseudo: StrictStr
    wpm: StrictInt
    accuracy: StrictInt


class SoloScoreRequest(BaseModel):
    duration: StrictInt
    punctuation: StrictBool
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


@app.get("/api/solo/text")
def get_solo_text_endpoint(
    duration: int = Query(default=30),
    punctuation: bool = Query(default=False),
) -> dict[str, object]:
    try:
        valid_duration = typing_engine.validate_duration(duration)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    text = typing_engine.generate_solo_text(duration=valid_duration, punctuation=punctuation)
    with db.connect() as conn:
        best = db.get_best_solo_score(conn, duration=valid_duration, punctuation=punctuation)
    return {
        "duration": valid_duration,
        "punctuation": punctuation,
        "text": text,
        "best_score": (
            {"wpm": best.wpm, "accuracy": best.accuracy, "pseudo": best.pseudo}
            if best is not None
            else None
        ),
    }


@app.post("/api/solo/scores", status_code=status.HTTP_201_CREATED)
def submit_solo_score_endpoint(body: SoloScoreRequest) -> dict[str, object]:
    try:
        valid_duration, valid_punct, cleaned_pseudo = typing_engine.validate_solo_score_payload(
            duration=body.duration,
            punctuation=body.punctuation,
            pseudo=body.pseudo,
            wpm=body.wpm,
            accuracy=body.accuracy,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    with db.connect() as conn:
        is_new_record, best_wpm = db.record_solo_score(
            conn,
            duration=valid_duration,
            punctuation=valid_punct,
            pseudo=cleaned_pseudo,
            wpm=body.wpm,
            accuracy=body.accuracy,
        )
    return {
        "duration": valid_duration,
        "punctuation": valid_punct,
        "pseudo": cleaned_pseudo,
        "wpm": body.wpm,
        "accuracy": body.accuracy,
        "is_new_record": is_new_record,
        "best_wpm": best_wpm,
    }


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
async def join_room_endpoint(code: str, body: PseudoRequest) -> dict[str, object]:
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
    public = rooms.public_room_dict(room)
    await ws_manager.broadcast(room.code, {"type": "room_state", "room": public})
    return {
        "code": room.code,
        "player_token": participant.token,
        "room": public,
    }


@app.post("/api/rooms/{code}/start")
async def start_room_endpoint(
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
            if ws_manager.has_connections(normalized):
                rooms.begin_countdown(room, x_player_token)
                db.save_room(conn, room)
            else:
                rooms.start_room(room, x_player_token)
                db.save_room(conn, room)
                return rooms.public_room_dict(room)
        except rooms.RoomError as exc:
            _raise_room_http_error(exc)

    step = _countdown_step_seconds()
    for remaining in (3, 2, 1):
        await ws_manager.broadcast(normalized, {"type": "countdown", "seconds": remaining})
        if step > 0:
            await asyncio.sleep(step)

    with db.connect() as conn:
        room = db.load_room(conn, normalized)
        if room is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Salon introuvable")
        try:
            rooms.start_room(room, x_player_token)
        except rooms.RoomError as exc:
            _raise_room_http_error(exc)
        db.save_room(conn, room)
    public = rooms.public_room_dict(room)
    await ws_manager.broadcast(normalized, {"type": "room_state", "room": public})
    return public


@app.post("/api/rooms/{code}/finish")
async def finish_room_endpoint(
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
                elapsed_seconds=body.elapsed_seconds,
            )
        except rooms.RoomError as exc:
            _raise_room_http_error(exc)
        db.save_room(conn, room)
        podium = rooms.compute_podium(room) if room.status == "finished" else []
        if room.status == "finished":
            db.save_room_results(conn, room, podium)
    public = rooms.public_room_dict(room)
    if room.status == "finished":
        await ws_manager.broadcast(
            normalized,
            {"type": "finished", "room": public, "podium": podium},
        )
    else:
        await ws_manager.broadcast(normalized, {"type": "room_state", "room": public})
    return public


@app.post("/api/rooms/{code}/restart")
async def restart_room_endpoint(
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
    public = rooms.public_room_dict(room)
    await ws_manager.broadcast(normalized, {"type": "room_state", "room": public})
    return public


@app.websocket("/api/rooms/{code}/ws")
async def room_websocket(
    websocket: WebSocket,
    code: str,
    token: str | None = Query(default=None),
) -> None:
    try:
        normalized = rooms.normalize_code(code)
    except rooms.RoomError:
        await websocket.close(code=4404)
        return

    with db.connect() as conn:
        room = db.load_room(conn, normalized)
    if room is None:
        await websocket.close(code=4404)
        return

    try:
        rooms.authenticate(room, token)
    except rooms.RoomAuthError:
        await websocket.close(code=4401)
        return

    await websocket.accept()
    send_queue = ws_manager.connect(normalized, websocket)

    async def _sender_loop() -> None:
        while True:
            payload = await send_queue.get()
            await websocket.send_json(payload)

    sender_task = asyncio.create_task(_sender_loop())
    send_queue.put_nowait({"type": "room_state", "room": rooms.public_room_dict(room)})

    try:
        while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                break
            try:
                raw_text = message.get("text")
                if not isinstance(raw_text, str):
                    raise rooms.RoomValidationError("Trame texte JSON requise")
                data = rooms.parse_ws_message(raw_text)
                msg_type = data.get("type")
                with db.connect() as conn:
                    current = db.load_room(conn, normalized)
                    if current is None:
                        await websocket.close(code=4404)
                        return
                    if msg_type == "cursor":
                        updated = rooms.update_cursor(
                            current,
                            token,
                            cursor=data.get("cursor"),
                            wpm=data.get("wpm"),
                            accuracy=data.get("accuracy"),
                        )
                        db.save_room(conn, current)
                        event = rooms.cursor_event_dict(updated)
                        await ws_manager.broadcast(normalized, event, exclude=websocket)
                    elif msg_type == "finish":
                        wpm_val = data.get("wpm")
                        acc_val = data.get("accuracy")
                        sec_val = data.get("elapsed_seconds")
                        if (
                            isinstance(wpm_val, bool)
                            or not isinstance(wpm_val, int)
                            or isinstance(acc_val, bool)
                            or not isinstance(acc_val, int)
                            or isinstance(sec_val, bool)
                            or not isinstance(sec_val, (int, float))
                        ):
                            raise rooms.RoomValidationError("Résultat de fin de course invalide")
                        rooms.finish_participant(
                            current,
                            token,
                            wpm=wpm_val,
                            accuracy=acc_val,
                            elapsed_seconds=sec_val,
                        )
                        db.save_room(conn, current)
                        podium = (
                            rooms.compute_podium(current) if current.status == "finished" else []
                        )
                        if current.status == "finished":
                            db.save_room_results(conn, current, podium)
                        public = rooms.public_room_dict(current)
                        if current.status == "finished":
                            await ws_manager.broadcast(
                                normalized,
                                {"type": "finished", "room": public, "podium": podium},
                            )
                        else:
                            await ws_manager.broadcast(
                                normalized,
                                {"type": "room_state", "room": public},
                            )
                    else:
                        raise rooms.RoomValidationError("Type de message WebSocket inconnu")
            except rooms.RoomError as exc:
                try:
                    send_queue.put_nowait({"type": "error", "detail": str(exc)})
                except asyncio.QueueFull:
                    break
    except WebSocketDisconnect:
        pass
    finally:
        ws_manager.disconnect(normalized, websocket)
        sender_task.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await sender_task
        if ws_manager.has_connections(normalized):
            with db.connect() as conn:
                after = db.load_room(conn, normalized)
            if after is not None:
                await ws_manager.broadcast(
                    normalized,
                    {"type": "room_state", "room": rooms.public_room_dict(after)},
                )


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

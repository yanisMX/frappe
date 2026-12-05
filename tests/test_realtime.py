from __future__ import annotations

import importlib
import json
import sqlite3
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from frappe.api import app


def _rooms() -> Any:
    return importlib.import_module("frappe.rooms")


def test_critere_1_ws_auth_jeton_valide_room_state_sans_jeton_et_refus(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Critère 1 [C05, C07] : WS accepté sur jeton valide sans fuite, refus 4401/4404."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "rt.db"))
    client = TestClient(app)

    created = client.post("/api/rooms", json={"pseudo": "Camille"}).json()
    code = created["code"]
    host_token = created["player_token"]

    # Salon inconnu -> fermeture 4404
    with (
        pytest.raises(WebSocketDisconnect) as exc_not_found,
        client.websocket_connect(f"/api/rooms/ZZZZ99/ws?token={host_token}") as ws,
    ):
        ws.receive_json()
    assert exc_not_found.value.code == 4404

    # Jeton absent -> fermeture 4401
    with (
        pytest.raises(WebSocketDisconnect) as exc_missing,
        client.websocket_connect(f"/api/rooms/{code}/ws") as ws,
    ):
        ws.receive_json()
    assert exc_missing.value.code == 4401

    # Jeton invalide (et non-ASCII) -> fermeture 4401
    for bad_token in ("jeton-invalide", "jeton-éàç"):
        with (
            pytest.raises(WebSocketDisconnect) as exc_invalid,
            client.websocket_connect(f"/api/rooms/{code}/ws?token={bad_token}") as ws,
        ):
            ws.receive_json()
        assert exc_invalid.value.code == 4401

    # Jeton valide -> room_state immédiat sans aucun jeton
    with client.websocket_connect(f"/api/rooms/{code}/ws?token={host_token}") as ws:
        event = ws.receive_json()
        assert event["type"] == "room_state"
        assert event["room"]["code"] == code
        serialized = json.dumps(event)
        assert host_token not in serialized
        assert "player_token" not in serialized
        assert '"token"' not in serialized


def test_critere_2_ws_countdown_depart_et_arrivee_depart_clients(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Critère 2 : arrivée/départ met à jour room_state et start diffuse countdown puis running."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "rt.db"))
    monkeypatch.setenv("FRAPPE_COUNTDOWN_STEP_SECONDS", "0.01")
    client = TestClient(app)

    created = client.post("/api/rooms", json={"pseudo": "Camille"}).json()
    code = created["code"]
    host_token = created["player_token"]

    with client.websocket_connect(f"/api/rooms/{code}/ws?token={host_token}") as ws_host:
        initial = ws_host.receive_json()
        assert initial["type"] == "room_state"
        assert len(initial["room"]["participants"]) == 1

        # Un second joueur rejoint via HTTP : l'hôte reçoit room_state mis à jour
        joined = client.post(f"/api/rooms/{code}/join", json={"pseudo": "Léna"}).json()
        guest_token = joined["player_token"]

        after_join = ws_host.receive_json()
        assert after_join["type"] == "room_state"
        assert [p["pseudo"] for p in after_join["room"]["participants"]] == ["Camille", "Léna"]

        with client.websocket_connect(f"/api/rooms/{code}/ws?token={guest_token}") as ws_guest:
            guest_init = ws_guest.receive_json()
            assert guest_init["type"] == "room_state"

            # L'hôte lance la course : tous reçoivent countdown (3, 2, 1) puis running
            start_res = client.post(
                f"/api/rooms/{code}/start",
                headers={"X-Player-Token": host_token},
            )
            assert start_res.status_code == 200

            for ws in (ws_host, ws_guest):
                ticks = [ws.receive_json(), ws.receive_json(), ws.receive_json()]
                assert [t["type"] for t in ticks] == ["countdown", "countdown", "countdown"]
                assert [t["seconds"] for t in ticks] == [3, 2, 1]
                running = ws.receive_json()
                assert running["type"] == "room_state"
                assert running["room"]["status"] == "running"
                assert running["room"]["text"] == start_res.json()["text"]

        # Départ de l'invité : l'hôte reçoit une mise à jour room_state
        after_leave = ws_host.receive_json()
        assert after_leave["type"] == "room_state"


def test_critere_3_ws_curseur_attribue_par_jeton_et_diffuse_en_direct(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Critère 3 [C05, C07] : curseur attribué par jeton (pseudo forgé ignoré) et diffusé."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "rt.db"))
    monkeypatch.setenv("FRAPPE_COUNTDOWN_STEP_SECONDS", "0")
    client = TestClient(app)

    created = client.post("/api/rooms", json={"pseudo": "Camille"}).json()
    code = created["code"]
    host_token = created["player_token"]
    joined = client.post(f"/api/rooms/{code}/join", json={"pseudo": "Léna"}).json()
    guest_token = joined["player_token"]

    client.post(f"/api/rooms/{code}/start", headers={"X-Player-Token": host_token})

    with (
        client.websocket_connect(f"/api/rooms/{code}/ws?token={host_token}") as ws_host,
        client.websocket_connect(f"/api/rooms/{code}/ws?token={guest_token}") as ws_guest,
    ):
        ws_host.receive_json()  # room_state initial
        ws_guest.receive_json()  # room_state initial

        # L'invité tente de forger le pseudo de l'hôte dans son message
        ws_guest.send_json(
            {
                "type": "cursor",
                "pseudo": "Camille",
                "cursor": 18,
                "wpm": 65,
                "accuracy": 98,
            }
        )

        update = ws_host.receive_json()
        assert update["type"] == "cursor"
        assert update["pseudo"] == "Léna"
        assert update["cursor"] == 18
        assert update["wpm"] == 65
        assert update["accuracy"] == 98

        serialized = json.dumps(update)
        assert host_token not in serialized
        assert guest_token not in serialized
        assert "token" not in serialized


def test_critere_4_ws_rejette_trames_invalides_sans_casser_salon(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Critère 4 [C06] : trames mal formées, > 1 Ko, hors phase ou hors bornes rejetées."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "rt.db"))
    monkeypatch.setenv("FRAPPE_COUNTDOWN_STEP_SECONDS", "0")
    client = TestClient(app)

    created = client.post("/api/rooms", json={"pseudo": "Camille"}).json()
    code = created["code"]
    host_token = created["player_token"]
    text_len = len(created["room"]["text"])
    joined = client.post(f"/api/rooms/{code}/join", json={"pseudo": "Léna"}).json()
    guest_token = joined["player_token"]

    # En phase waiting : cursor refusé avec événement error
    with client.websocket_connect(f"/api/rooms/{code}/ws?token={host_token}") as ws_wait:
        ws_wait.receive_json()
        ws_wait.send_json({"type": "cursor", "cursor": 5, "wpm": 40, "accuracy": 95})
        err_wait = ws_wait.receive_json()
        assert err_wait["type"] == "error"

    client.post(f"/api/rooms/{code}/start", headers={"X-Player-Token": host_token})

    with (
        client.websocket_connect(f"/api/rooms/{code}/ws?token={host_token}") as ws_host,
        client.websocket_connect(f"/api/rooms/{code}/ws?token={guest_token}") as ws_guest,
    ):
        ws_host.receive_json()
        ws_guest.receive_json()

        # JSON mal formé
        ws_guest.send_text("{invalide")
        assert ws_guest.receive_json()["type"] == "error"

        # Trame JSON valide > 1 Ko (prouve la borne MAX_WS_FRAME_BYTES, C06 / F-016)
        oversized_json = json.dumps(
            {
                "type": "cursor",
                "cursor": 5,
                "wpm": 50,
                "accuracy": 95,
                "pad": "x" * 1024,
            }
        )
        assert len(oversized_json.encode("utf-8")) > 1024
        ws_guest.send_text(oversized_json)
        assert ws_guest.receive_json()["type"] == "error"

        # Trame binaire rejetée proprement sans couper le salon (C06)
        ws_guest.send_bytes(b"\x00\x01\x02\x03")
        assert ws_guest.receive_json()["type"] == "error"

        # Trame finish avec elapsed_seconds géant (10**310) -> error sans OverflowError (C06)
        ws_guest.send_text(
            '{"type":"finish","wpm":50,"accuracy":95,"elapsed_seconds":' + ("1" + "0" * 310) + "}"
        )
        assert ws_guest.receive_json()["type"] == "error"

        # Curseur négatif, > longueur du texte, booléen ou WPM hors bornes
        for bad_frame in (
            {"type": "cursor", "cursor": -1, "wpm": 50, "accuracy": 95},
            {"type": "cursor", "cursor": text_len + 1, "wpm": 50, "accuracy": 95},
            {"type": "cursor", "cursor": True, "wpm": 50, "accuracy": 95},
            {"type": "cursor", "cursor": 5, "wpm": 301, "accuracy": 95},
            {"type": "cursor", "cursor": 5, "wpm": 50, "accuracy": 105},
        ):
            ws_guest.send_json(bad_frame)
            assert ws_guest.receive_json()["type"] == "error"

        # Le salon reste intact : une mise à jour valide passe normalement
        ws_host.send_json({"type": "cursor", "cursor": 10, "wpm": 55, "accuracy": 99})
        valid_update = ws_guest.receive_json()
        assert valid_update["type"] == "cursor"
        assert valid_update["pseudo"] == "Camille"
        assert valid_update["cursor"] == 10

    # Vérification sur le cœur pur
    mod = _rooms()
    state, host = mod.create_room("Camille")
    mod.start_room(state, host.token)
    with pytest.raises(mod.RoomValidationError):
        mod.update_cursor(state, host.token, -1, 50, 95)
    with pytest.raises(mod.RoomValidationError):
        mod.update_cursor(state, host.token, len(state.text) + 1, 50, 95)
    with pytest.raises(mod.RoomValidationError):
        mod.parse_ws_message(
            json.dumps(
                {
                    "type": "cursor",
                    "cursor": 1,
                    "wpm": 50,
                    "accuracy": 95,
                    "pad": "a" * 1024,
                }
            )
        )


def test_critere_4_ws_refuse_curseur_apres_finish(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Critère 4 [C06] : un joueur ayant déjà envoyé finish ne peut plus déplacer son curseur."""
    mod = _rooms()
    state, host = mod.create_room("Camille")
    guest = mod.join_room(state, "Léna")
    mod.start_room(state, host.token)
    mod.finish_participant(state, guest.token, 75, 98, 28.0)
    with pytest.raises(mod.RoomConflictError):
        mod.update_cursor(state, guest.token, 5, 10, 50)

    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "rt.db"))
    monkeypatch.setenv("FRAPPE_COUNTDOWN_STEP_SECONDS", "0")
    client = TestClient(app)

    created = client.post("/api/rooms", json={"pseudo": "Camille"}).json()
    code = created["code"]
    host_token = created["player_token"]
    joined = client.post(f"/api/rooms/{code}/join", json={"pseudo": "Léna"}).json()
    guest_token = joined["player_token"]

    client.post(f"/api/rooms/{code}/start", headers={"X-Player-Token": host_token})

    with (
        client.websocket_connect(f"/api/rooms/{code}/ws?token={host_token}") as ws_host,
        client.websocket_connect(f"/api/rooms/{code}/ws?token={guest_token}") as ws_guest,
    ):
        ws_host.receive_json()
        ws_guest.receive_json()

        ws_guest.send_json({"type": "finish", "wpm": 75, "accuracy": 98, "elapsed_seconds": 28.0})
        ws_host.receive_json()
        ws_guest.receive_json()

        # Une mise à jour cursor après finish est rejetée par error sur le WebSocket
        ws_guest.send_json({"type": "cursor", "cursor": 5, "wpm": 10, "accuracy": 50})
        err = ws_guest.receive_json()
        assert err["type"] == "error"


def test_critere_5_ws_fin_dernier_joueur_persiste_podium_et_diffuse_finished(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Critère 5 : fin du dernier joueur sur WS -> finished, podium SQLite et diffusion."""
    db_file = tmp_path / "rt.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    monkeypatch.setenv("FRAPPE_COUNTDOWN_STEP_SECONDS", "0")
    client = TestClient(app)

    created = client.post("/api/rooms", json={"pseudo": "Camille"}).json()
    code = created["code"]
    host_token = created["player_token"]
    joined = client.post(f"/api/rooms/{code}/join", json={"pseudo": "Léna"}).json()
    guest_token = joined["player_token"]

    client.post(f"/api/rooms/{code}/start", headers={"X-Player-Token": host_token})

    with (
        client.websocket_connect(f"/api/rooms/{code}/ws?token={host_token}") as ws_host,
        client.websocket_connect(f"/api/rooms/{code}/ws?token={guest_token}") as ws_guest,
    ):
        ws_host.receive_json()
        ws_guest.receive_json()

        # Premier joueur termine
        ws_guest.send_json({"type": "finish", "wpm": 79, "accuracy": 99, "elapsed_seconds": 26.5})
        # Les clients reçoivent room_state (toujours running en attente du second)
        first_host = ws_host.receive_json()
        first_guest = ws_guest.receive_json()
        assert first_host["type"] == "room_state"
        assert first_guest["type"] == "room_state"

        # Dernier joueur termine -> événement finished diffusé à tous
        ws_host.send_json({"type": "finish", "wpm": 66, "accuracy": 96, "elapsed_seconds": 32.1})
        fin_host = ws_host.receive_json()
        fin_guest = ws_guest.receive_json()

        for msg in (fin_host, fin_guest):
            assert msg["type"] == "finished"
            assert msg["room"]["status"] == "finished"
            assert [row["pseudo"] for row in msg["podium"]] == ["Léna", "Camille"]
            assert [row["rank"] for row in msg["podium"]] == [1, 2]

    # Persistance SQLite dans rooms et room_results
    reloaded = client.get(f"/api/rooms/{code}").json()
    assert reloaded["status"] == "finished"
    assert [row["pseudo"] for row in reloaded["podium"]] == ["Léna", "Camille"]

    with sqlite3.connect(db_file) as conn:
        rows = conn.execute(
            "SELECT rank, pseudo, wpm FROM room_results WHERE room_code = ? ORDER BY rank ASC",
            (code,),
        ).fetchall()
    assert rows == [(1, "Léna", 79), (2, "Camille", 66)]

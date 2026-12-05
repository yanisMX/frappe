from __future__ import annotations

import importlib
import json
import re
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from frappe.api import app


def _rooms() -> Any:
    return importlib.import_module("frappe.rooms")


def test_critere_1_post_rooms_cree_salon_waiting_code_6_jeton_et_sqlite(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Critère 1 : POST /api/rooms crée un salon waiting, code 6 car., jeton opaque et SQLite."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "rooms.db"))
    client = TestClient(app)

    response = client.post("/api/rooms", json={"pseudo": "Camille"})
    assert response.status_code == 201
    data = response.json()

    code = data["code"]
    token = data["player_token"]
    assert re.fullmatch(r"[A-Z0-9]{6}", code)
    assert isinstance(token, str) and len(token) >= 20

    room = data["room"]
    assert room["code"] == code
    assert room["status"] == "waiting"
    assert isinstance(room["text"], str) and len(room["text"]) > 20
    assert len(room["participants"]) == 1
    assert room["participants"][0]["pseudo"] == "Camille"
    assert room["participants"][0]["is_host"] is True

    # Persistance SQLite vérifiée par une lecture ultérieure
    fetched = client.get(f"/api/rooms/{code}")
    assert fetched.status_code == 200
    assert fetched.json()["code"] == code
    assert fetched.json()["status"] == "waiting"

    # Cœur pur : génération et création
    mod = _rooms()
    state, host = mod.create_room("Camille")
    assert state.status == "waiting"
    assert host.is_host is True
    assert re.fullmatch(r"[A-Z0-9]{6}", state.code)


def test_critere_2_join_salon_et_refus_c03(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """Critère 2 [C03] : entrée joueur, refus 404/422/409 (doublon, plein à 8, déjà lancé)."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "rooms.db"))
    client = TestClient(app)

    created = client.post("/api/rooms", json={"pseudo": "Camille"}).json()
    code = created["code"]
    host_token = created["player_token"]

    # Code inexistant -> 404
    assert client.post("/api/rooms/ZZZZ99/join", json={"pseudo": "Léna"}).status_code == 404

    # Pseudo vide ou > 20 caractères -> 422
    assert client.post(f"/api/rooms/{code}/join", json={"pseudo": ""}).status_code == 422
    assert client.post(f"/api/rooms/{code}/join", json={"pseudo": "   "}).status_code == 422
    assert client.post(f"/api/rooms/{code}/join", json={"pseudo": "x" * 21}).status_code == 422

    # Doublon de pseudo (insensible à la casse) -> 409
    assert client.post(f"/api/rooms/{code}/join", json={"pseudo": "Camille"}).status_code == 409
    assert client.post(f"/api/rooms/{code}/join", json={"pseudo": "camille"}).status_code == 409

    # Code insensible à la casse à la saisie utilisateur : 7 autres joueurs (total 8)
    tokens = {host_token}
    for idx in range(2, 9):
        res = client.post(f"/api/rooms/{code.lower()}/join", json={"pseudo": f"Joueur{idx}"})
        assert res.status_code == 201
        tok = res.json()["player_token"]
        assert isinstance(tok, str) and len(tok) >= 20
        assert tok not in tokens
        tokens.add(tok)

    # 9e joueur refusé (salon plein à 8) -> 409
    assert client.post(f"/api/rooms/{code}/join", json={"pseudo": "Neuvieme"}).status_code == 409

    # Salon déjà lancé -> refus d'entrée (409)
    created_2 = client.post("/api/rooms", json={"pseudo": "Hote"}).json()
    code_2 = created_2["code"]
    start_res = client.post(
        f"/api/rooms/{code_2}/start",
        headers={"X-Player-Token": created_2["player_token"]},
    )
    assert start_res.status_code == 200
    assert client.post(f"/api/rooms/{code_2}/join", json={"pseudo": "Retard"}).status_code == 409


def test_critere_3_get_room_retourne_etat_sans_fuite_de_jetons_c04(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Critère 3 [C04] : GET /api/rooms/{code} n'expose aucun jeton de participant."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "rooms.db"))
    client = TestClient(app)

    created = client.post("/api/rooms", json={"pseudo": "Camille"}).json()
    code = created["code"]
    host_token = created["player_token"]
    joined = client.post(f"/api/rooms/{code}/join", json={"pseudo": "Léna"}).json()
    guest_token = joined["player_token"]

    res = client.get(f"/api/rooms/{code}")
    assert res.status_code == 200
    body = res.json()
    serialized = json.dumps(body)

    assert host_token not in serialized
    assert guest_token not in serialized
    assert "player_token" not in serialized
    assert '"token"' not in serialized

    assert body["code"] == code
    assert body["status"] == "waiting"
    assert isinstance(body["text"], str) and body["text"]
    assert [p["pseudo"] for p in body["participants"]] == ["Camille", "Léna"]
    assert body["podium"] == []


def test_critere_4_start_et_restart_autorisation_hote_c01_c02(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Critère 4 [C01, C02] : seuls le jeton hôte peut lancer ou relancer une manche."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "rooms.db"))
    client = TestClient(app)

    created = client.post("/api/rooms", json={"pseudo": "Camille"}).json()
    code = created["code"]
    host_token = created["player_token"]
    first_text = created["room"]["text"]

    joined = client.post(f"/api/rooms/{code}/join", json={"pseudo": "Léna"}).json()
    guest_token = joined["player_token"]

    # Jeton absent -> 401
    assert client.post(f"/api/rooms/{code}/start").status_code == 401
    # Jeton invalide -> 401
    assert (
        client.post(
            f"/api/rooms/{code}/start",
            headers={"X-Player-Token": "faux-jeton-inconnu"},
        ).status_code
        == 401
    )
    # Jeton invité -> 403 (même si le corps tente d'usurper l'hôte)
    assert (
        client.post(
            f"/api/rooms/{code}/start",
            headers={"X-Player-Token": guest_token},
            json={"pseudo": "Camille", "is_host": True},
        ).status_code
        == 403
    )

    # Jeton hôte -> 200 et passage en running
    started = client.post(
        f"/api/rooms/{code}/start",
        headers={"X-Player-Token": host_token},
    )
    assert started.status_code == 200
    assert started.json()["status"] == "running"

    # Les deux joueurs terminent la manche
    assert (
        client.post(
            f"/api/rooms/{code}/finish",
            headers={"X-Player-Token": guest_token},
            json={"wpm": 76, "accuracy": 99, "elapsed_seconds": 30.5},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/rooms/{code}/finish",
            headers={"X-Player-Token": host_token},
            json={"wpm": 68, "accuracy": 97, "elapsed_seconds": 34.0},
        ).status_code
        == 200
    )

    # Restart : jeton absent (401), invalide (401), invité (403)
    assert client.post(f"/api/rooms/{code}/restart").status_code == 401
    assert (
        client.post(
            f"/api/rooms/{code}/restart",
            headers={"X-Player-Token": "invalide"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            f"/api/rooms/{code}/restart",
            headers={"X-Player-Token": guest_token},
        ).status_code
        == 403
    )

    # Restart par l'hôte -> nouvelle manche waiting avec un nouveau texte
    restarted = client.post(
        f"/api/rooms/{code}/restart",
        headers={"X-Player-Token": host_token},
    )
    assert restarted.status_code == 200
    restarted_data = restarted.json()
    assert restarted_data["status"] == "waiting"
    assert restarted_data["text"] != first_text
    assert restarted_data["podium"] == []


def test_critere_5_finish_identifie_par_jeton_valide_bornes_et_persiste_podium_c01(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Critère 5 [C01] : finish lit X-Player-Token, refuse bornes invalides et calcule le podium."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "rooms.db"))
    client = TestClient(app)

    created = client.post("/api/rooms", json={"pseudo": "Camille"}).json()
    code = created["code"]
    host_token = created["player_token"]
    joined = client.post(f"/api/rooms/{code}/join", json={"pseudo": "Théo"}).json()
    guest_token = joined["player_token"]

    client.post(f"/api/rooms/{code}/start", headers={"X-Player-Token": host_token})

    # Jeton absent ou invalide -> 401
    assert (
        client.post(
            f"/api/rooms/{code}/finish",
            json={"wpm": 60, "accuracy": 95, "elapsed_seconds": 35.0},
        ).status_code
        == 401
    )
    assert (
        client.post(
            f"/api/rooms/{code}/finish",
            headers={"X-Player-Token": "mauvais-jeton"},
            json={"wpm": 60, "accuracy": 95, "elapsed_seconds": 35.0},
        ).status_code
        == 401
    )

    # Valeurs hors bornes -> 422
    for invalid in (
        {"wpm": -1, "accuracy": 95, "elapsed_seconds": 30.0},
        {"wpm": 301, "accuracy": 95, "elapsed_seconds": 30.0},
        {"wpm": 60, "accuracy": -1, "elapsed_seconds": 30.0},
        {"wpm": 60, "accuracy": 101, "elapsed_seconds": 30.0},
        {"wpm": 60, "accuracy": 95, "elapsed_seconds": 0.0},
        {"wpm": 60, "accuracy": 95, "elapsed_seconds": -5.0},
    ):
        res = client.post(
            f"/api/rooms/{code}/finish",
            headers={"X-Player-Token": host_token},
            json=invalid,
        )
        assert res.status_code == 422, f"attendu 422 pour {invalid}"

    # Un corps contenant un autre pseudo est ignoré : l'identité vient uniquement de X-Player-Token
    first_finish = client.post(
        f"/api/rooms/{code}/finish",
        headers={"X-Player-Token": guest_token},
        json={"pseudo": "Camille", "wpm": 74, "accuracy": 98, "elapsed_seconds": 28.4},
    )
    assert first_finish.status_code == 200
    assert first_finish.json()["status"] == "running"

    second_finish = client.post(
        f"/api/rooms/{code}/finish",
        headers={"X-Player-Token": host_token},
        json={"wpm": 62, "accuracy": 96, "elapsed_seconds": 35.2},
    )
    assert second_finish.status_code == 200
    finished_room = second_finish.json()
    assert finished_room["status"] == "finished"

    # Podium ordonné : Théo (28.4 s) 1er, Camille (35.2 s) 2e
    podium = finished_room["podium"]
    assert len(podium) == 2
    assert podium[0]["rank"] == 1
    assert podium[0]["pseudo"] == "Théo"
    assert podium[0]["wpm"] == 74
    assert podium[1]["rank"] == 2
    assert podium[1]["pseudo"] == "Camille"
    assert podium[1]["wpm"] == 62

    # Relu depuis SQLite via GET /api/rooms/{code}
    reloaded = client.get(f"/api/rooms/{code}").json()
    assert reloaded["status"] == "finished"
    assert [entry["pseudo"] for entry in reloaded["podium"]] == ["Théo", "Camille"]

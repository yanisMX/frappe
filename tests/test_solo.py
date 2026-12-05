from __future__ import annotations

import importlib
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from frappe.api import app


def _engine() -> Any:
    return importlib.import_module("frappe.typing_engine")


def test_critere_1_moteur_pur_paliers_wpm_precision_deblocage() -> None:
    """Vérifie le critère 1 : 6 paliers français, WPM exact, précision et déblocage."""
    engine = _engine()
    stages = engine.list_stages()
    assert len(stages) == 6
    assert [stage.id for stage in stages] == [1, 2, 3, 4, 5, 6]
    # Seuils croissants et textes français non vides avec accents dans le corpus
    assert all(stage.min_wpm > 0 and 0 < stage.min_accuracy <= 100 for stage in stages)
    assert all(stages[i].min_wpm < stages[i + 1].min_wpm for i in range(len(stages) - 1))
    corpus = " ".join(stage.text for stage in stages)
    assert any(ch in corpus for ch in "éèêàç")

    # WPM exact : 250 caractères corrects = 50 mots en 60 s -> 50 WPM
    assert engine.compute_wpm(250, 60.0) == 50
    assert engine.compute_wpm(100, 30.0) == 40
    assert engine.compute_wpm(0, 10.0) == 0
    assert engine.compute_wpm(50, 0.0) == 0

    # Précision en pourcentage
    assert engine.compute_accuracy(95, 100) == 95
    assert engine.compute_accuracy(0, 0) == 100

    # Déblocage du palier suivant uniquement si WPM et précision >= seuils
    stage_1 = stages[0]
    passed = engine.evaluate_attempt(
        stage=stage_1,
        correct_chars=stage_1.min_wpm * 5,
        total_typed=stage_1.min_wpm * 5,
        elapsed_seconds=60.0,
    )
    assert passed.passed is True
    assert passed.unlocked_next == 2

    too_slow = engine.evaluate_attempt(
        stage=stage_1,
        correct_chars=(stage_1.min_wpm - 5) * 5,
        total_typed=(stage_1.min_wpm - 5) * 5,
        elapsed_seconds=60.0,
    )
    assert too_slow.passed is False
    assert too_slow.unlocked_next is None

    too_inaccurate = engine.evaluate_attempt(
        stage=stage_1,
        correct_chars=stage_1.min_wpm * 5,
        total_typed=stage_1.min_wpm * 10,
        elapsed_seconds=60.0,
    )
    assert too_inaccurate.passed is False
    assert too_inaccurate.unlocked_next is None


def test_critere_2_get_api_stages_retourne_six_paliers_et_meilleur_score_null(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Vérifie le critère 2 : GET /api/stages retourne 6 paliers avec best_score null."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "solo.db"))
    client = TestClient(app)

    response = client.get("/api/stages")
    assert response.status_code == 200
    body = response.json()
    stages = body["stages"]
    assert len(stages) == 6
    assert [item["id"] for item in stages] == [1, 2, 3, 4, 5, 6]
    for item in stages:
        assert isinstance(item["title"], str) and item["title"]
        assert isinstance(item["text"], str) and item["text"]
        assert isinstance(item["min_wpm"], int)
        assert isinstance(item["min_accuracy"], int)
        assert item["best_score"] is None


def test_critere_3_post_score_valide_persiste_et_met_a_jour_record(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Vérifie le critère 3 : POST /api/stages/{id}/scores persiste et met à jour le record."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "solo.db"))
    client = TestClient(app)

    first = client.post(
        "/api/stages/1/scores",
        json={"pseudo": "Camille", "wpm": 52, "accuracy": 97},
    )
    assert first.status_code == 201
    first_data = first.json()
    assert first_data["stage_id"] == 1
    assert first_data["pseudo"] == "Camille"
    assert first_data["wpm"] == 52
    assert first_data["accuracy"] == 97
    assert first_data["is_new_record"] is True
    assert first_data["best_wpm"] == 52

    lower = client.post(
        "/api/stages/1/scores",
        json={"pseudo": "Théo", "wpm": 41, "accuracy": 95},
    )
    assert lower.status_code == 201
    assert lower.json()["is_new_record"] is False
    assert lower.json()["best_wpm"] == 52

    higher = client.post(
        "/api/stages/1/scores",
        json={"pseudo": "Léna", "wpm": 68, "accuracy": 99},
    )
    assert higher.status_code == 201
    assert higher.json()["is_new_record"] is True
    assert higher.json()["best_wpm"] == 68

    listing = client.get("/api/stages")
    assert listing.status_code == 200
    stage_1 = listing.json()["stages"][0]
    assert stage_1["best_score"] == {"wpm": 68, "accuracy": 99, "pseudo": "Léna"}
    assert listing.json()["stages"][1]["best_score"] is None


def test_critere_4_post_score_refuse_entrees_invalides_sans_ecrire(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Vérifie le critère 4 : refus 404/422 sur entrées invalides sans écriture SQLite."""
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "solo.db"))
    client = TestClient(app)

    unknown = client.post(
        "/api/stages/99/scores",
        json={"pseudo": "Camille", "wpm": 50, "accuracy": 95},
    )
    assert unknown.status_code == 404

    invalid_payloads = [
        {"pseudo": "", "wpm": 50, "accuracy": 95},
        {"pseudo": "   ", "wpm": 50, "accuracy": 95},
        {"pseudo": "a" * 21, "wpm": 50, "accuracy": 95},
        {"pseudo": "Camille", "wpm": -1, "accuracy": 95},
        {"pseudo": "Camille", "wpm": 301, "accuracy": 95},
        {"pseudo": "Camille", "wpm": 50, "accuracy": -1},
        {"pseudo": "Camille", "wpm": 50, "accuracy": 101},
    ]
    for payload in invalid_payloads:
        response = client.post("/api/stages/1/scores", json=payload)
        assert response.status_code == 422, f"attendu 422 pour {payload}"

    # Aucun score invalide n'a été écrit en base
    listing = client.get("/api/stages")
    assert listing.status_code == 200
    assert listing.json()["stages"][0]["best_score"] is None

    # Refus également vérifiés sur le cœur pur
    engine = _engine()
    with pytest.raises(LookupError):
        engine.validate_score_payload(99, "Camille", 50, 95)
    with pytest.raises(ValueError):
        engine.validate_score_payload(1, "", 50, 95)
    with pytest.raises(ValueError):
        engine.validate_score_payload(1, "Camille", 301, 95)
    with pytest.raises(ValueError):
        engine.validate_score_payload(1, "Camille", 50, 105)

"""Application FastAPI : /health, routes API et front construit (web/dist) sur la même origine."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, StrictInt, StrictStr

from frappe import db, typing_engine

WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"

app = FastAPI(title="frappe")


class ScoreRequest(BaseModel):
    pseudo: StrictStr
    wpm: StrictInt
    accuracy: StrictInt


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

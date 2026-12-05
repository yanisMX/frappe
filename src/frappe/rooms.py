"""Cœur pur des salons multijoueur : machine à états, jetons opaques, bornage et podium."""

from __future__ import annotations

import json
import math
import re
import secrets
import string
from dataclasses import dataclass, field

from frappe.typing_engine import MAX_WPM, validate_pseudo

MAX_ROOM_PLAYERS = 8
MAX_ELAPSED_SECONDS = 3600.0
MAX_WS_FRAME_BYTES = 1024
CODE_LENGTH = 6
_CODE_ALPHABET = string.ascii_uppercase + string.digits
_CODE_PATTERN = re.compile(r"^[A-Z0-9]{6}$")
_CURSOR_COLORS: tuple[str, ...] = ("amber", "teal", "coral")

RACE_TEXTS: tuple[str, ...] = (
    (
        "Sur le clavier mécanique, chaque touche répond sans délai. Les regards restent fixes "
        "sur la ligne suivante pendant que les curseurs adverses glissent au fil des mots "
        "français, précis et réguliers jusqu'au point final."
    ),
    (
        "À l'atelier, la précision précède toujours la vitesse. Chaque accent trouvé du premier "
        "coup évite un retour arrière coûteux et garde la cadence intacte jusqu'à la dernière "
        "syllabe de la phrase."
    ),
    (
        "Dès le signal du départ, les doigts retrouvent leurs repères sans quitter l'écran. "
        "Lire deux mots d'avance transforme une suite de caractères en un mouvement continu, "
        "calme et parfaitement maîtrisé."
    ),
    (
        "Sous la lumière sobre du bureau, le rythme s'installe mesure après mesure. Les fautes "
        "s'effacent dès que l'attention reste posée sur la régularité plutôt que sur la hâte "
        "du chronomètre."
    ),
    (
        "Entre deux phrases françaises, la ponctuation marque la respiration du texte. Tenir "
        "la cadence sur les virgules, les apostrophes et les majuscules fait toute la différence "
        "sur la ligne d'arrivée."
    ),
)


class RoomError(Exception):
    """Erreur métier de la machine à états des salons."""


class RoomNotFoundError(RoomError):
    """Salon introuvable ou code invalide."""


class RoomValidationError(RoomError):
    """Entrée invalide (pseudo, score ou bornes)."""


class RoomAuthError(RoomError):
    """Jeton de participant absent ou inconnu (401)."""


class RoomForbiddenError(RoomError):
    """Action réservée à l'hôte du salon (403)."""


class RoomConflictError(RoomError):
    """Conflit d'état (salon plein, pseudo pris, phase incompatible) (409)."""


@dataclass
class Participant:
    pseudo: str
    token: str = field(repr=False)
    is_host: bool = False
    color: str = "amber"
    cursor: int = 0
    wpm: int = 0
    accuracy: int = 100
    finished_seconds: float | None = None


@dataclass
class RoomState:
    code: str
    status: str
    text: str
    round_number: int = 1
    participants: list[Participant] = field(default_factory=list)


def normalize_code(code: str) -> str:
    """Normalise un code de salon en 6 caractères alphanumériques majuscules."""
    cleaned = code.strip().upper()
    if not _CODE_PATTERN.fullmatch(cleaned):
        raise RoomNotFoundError("Salon introuvable")
    return cleaned


def generate_room_code() -> str:
    """Génère un code de salon court de 6 caractères alphanumériques majuscules."""
    return "".join(secrets.choice(_CODE_ALPHABET) for _ in range(CODE_LENGTH))


def generate_player_token() -> str:
    """Génère un jeton opaque aléatoire pour un participant."""
    return secrets.token_urlsafe(24)


def pick_race_text(exclude: str | None = None) -> str:
    """Choisit un texte français de course, différent du texte précédent si fourni."""
    candidates = [text for text in RACE_TEXTS if text != exclude] or list(RACE_TEXTS)
    return secrets.choice(candidates)


def _assign_color(index: int) -> str:
    return _CURSOR_COLORS[index % len(_CURSOR_COLORS)]


def create_room(
    host_pseudo: str,
    code: str | None = None,
    token: str | None = None,
) -> tuple[RoomState, Participant]:
    """Crée un nouveau salon en état waiting avec son hôte."""
    try:
        cleaned_pseudo = validate_pseudo(host_pseudo)
    except ValueError as exc:
        raise RoomValidationError(str(exc)) from exc

    room_code = normalize_code(code) if code is not None else generate_room_code()
    host_token = token if token is not None else generate_player_token()
    host = Participant(
        pseudo=cleaned_pseudo,
        token=host_token,
        is_host=True,
        color=_assign_color(0),
    )
    room = RoomState(
        code=room_code,
        status="waiting",
        text=pick_race_text(),
        round_number=1,
        participants=[host],
    )
    return room, host


def join_room(
    room: RoomState,
    pseudo: str,
    token: str | None = None,
) -> Participant:
    """Inscrit un nouveau participant si le salon est ouvert, non plein et le pseudo libre."""
    try:
        cleaned_pseudo = validate_pseudo(pseudo)
    except ValueError as exc:
        raise RoomValidationError(str(exc)) from exc

    if room.status != "waiting":
        raise RoomConflictError("La course a déjà démarré")
    if len(room.participants) >= MAX_ROOM_PLAYERS:
        raise RoomConflictError(f"Le salon est plein ({MAX_ROOM_PLAYERS} joueurs maximum)")

    lowered = cleaned_pseudo.casefold()
    if any(p.pseudo.casefold() == lowered for p in room.participants):
        raise RoomConflictError("Ce pseudo est déjà utilisé dans ce salon")

    participant = Participant(
        pseudo=cleaned_pseudo,
        token=token if token is not None else generate_player_token(),
        is_host=False,
        color=_assign_color(len(room.participants)),
    )
    room.participants.append(participant)
    return participant


def authenticate(room: RoomState, token: str | None) -> Participant:
    """Identifie le participant uniquement à partir de son jeton opaque (C01)."""
    if not token or not isinstance(token, str):
        raise RoomAuthError("Jeton de participant requis")
    token_bytes = token.encode("utf-8")
    matched: Participant | None = None
    for participant in room.participants:
        if secrets.compare_digest(participant.token.encode("utf-8"), token_bytes):
            matched = participant
    if matched is None:
        raise RoomAuthError("Jeton de participant invalide")
    return matched


def require_host(room: RoomState, token: str | None) -> Participant:
    """Vérifie que le jeton appartient à l'hôte du salon (C02)."""
    participant = authenticate(room, token)
    if not participant.is_host:
        raise RoomForbiddenError("Action réservée à l'hôte du salon")
    return participant


def begin_countdown(room: RoomState, token: str | None) -> RoomState:
    """Passe le salon en compte à rebours (hôte uniquement, depuis waiting)."""
    require_host(room, token)
    if room.status != "waiting":
        raise RoomConflictError("Le salon n'est pas en attente")
    room.status = "countdown"
    return room


def start_room(room: RoomState, token: str | None) -> RoomState:
    """Démarre la course (hôte uniquement, depuis waiting ou countdown)."""
    require_host(room, token)
    if room.status not in ("waiting", "countdown"):
        raise RoomConflictError("Le salon n'est pas en attente")
    room.status = "running"
    for participant in room.participants:
        participant.cursor = 0
        participant.wpm = 0
        participant.accuracy = 100
        participant.finished_seconds = None
    return room


def parse_ws_message(raw: str) -> dict[str, object]:
    """Valide la taille (<= 1 Ko) et le format JSON objet d'une trame WebSocket (C06)."""
    if not isinstance(raw, str):
        raise RoomValidationError("Trame WebSocket invalide")
    if len(raw.encode("utf-8")) > MAX_WS_FRAME_BYTES:
        raise RoomValidationError(f"Trame trop volumineuse (max {MAX_WS_FRAME_BYTES} octets)")
    try:
        parsed: object = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise RoomValidationError("JSON mal formé") from exc
    if not isinstance(parsed, dict):
        raise RoomValidationError("Un objet JSON est attendu")
    return parsed


def update_cursor(
    room: RoomState,
    token: str | None,
    cursor: object,
    wpm: object,
    accuracy: object,
) -> Participant:
    """Met à jour la position du curseur du participant identifié par son jeton (C05, C06)."""
    participant = authenticate(room, token)
    if room.status != "running":
        raise RoomConflictError("Aucune course active dans ce salon")
    if participant.finished_seconds is not None:
        raise RoomConflictError("Vous avez déjà terminé cette manche")
    if (
        isinstance(cursor, bool)
        or not isinstance(cursor, int)
        or not (0 <= cursor <= len(room.text))
    ):
        raise RoomValidationError("Index de curseur hors bornes")
    if isinstance(wpm, bool) or not isinstance(wpm, int) or not (0 <= wpm <= MAX_WPM):
        raise RoomValidationError(f"Le WPM doit être compris entre 0 et {MAX_WPM}")
    if isinstance(accuracy, bool) or not isinstance(accuracy, int) or not (0 <= accuracy <= 100):
        raise RoomValidationError("La précision doit être comprise entre 0 et 100")

    participant.cursor = cursor
    participant.wpm = wpm
    participant.accuracy = accuracy
    return participant


def cursor_event_dict(participant: Participant) -> dict[str, object]:
    """Événement public de curseur diffusé au salon : aucun jeton exposé (C07)."""
    return {
        "type": "cursor",
        "pseudo": participant.pseudo,
        "color": participant.color,
        "cursor": participant.cursor,
        "wpm": participant.wpm,
        "accuracy": participant.accuracy,
    }


def finish_participant(
    room: RoomState,
    token: str | None,
    wpm: int,
    accuracy: int,
    elapsed_seconds: int | float,
) -> RoomState:
    """Enregistre la fin de frappe du participant identifié par son jeton."""
    participant = authenticate(room, token)
    if room.status != "running":
        raise RoomConflictError("Aucune course active dans ce salon")
    if participant.finished_seconds is not None:
        raise RoomConflictError("Vous avez déjà terminé cette manche")
    if isinstance(wpm, bool) or not isinstance(wpm, int) or not (0 <= wpm <= MAX_WPM):
        raise RoomValidationError(f"Le WPM doit être compris entre 0 et {MAX_WPM}")
    if isinstance(accuracy, bool) or not isinstance(accuracy, int) or not (0 <= accuracy <= 100):
        raise RoomValidationError("La précision doit être comprise entre 0 et 100")
    if isinstance(elapsed_seconds, bool) or not isinstance(elapsed_seconds, (int, float)):
        raise RoomValidationError("Le temps de course est invalide")
    if isinstance(elapsed_seconds, float) and not math.isfinite(elapsed_seconds):
        raise RoomValidationError("Le temps de course est invalide")
    if elapsed_seconds <= 0 or elapsed_seconds > MAX_ELAPSED_SECONDS:
        raise RoomValidationError("Le temps de course est invalide")
    try:
        elapsed_float = float(elapsed_seconds)
    except OverflowError as exc:
        raise RoomValidationError("Le temps de course est invalide") from exc
    if not math.isfinite(elapsed_float):
        raise RoomValidationError("Le temps de course est invalide")

    participant.cursor = len(room.text)
    participant.wpm = wpm
    participant.accuracy = accuracy
    participant.finished_seconds = round(elapsed_float, 2)

    if all(p.finished_seconds is not None for p in room.participants):
        room.status = "finished"
    return room


def restart_room(room: RoomState, token: str | None) -> RoomState:
    """Ouvre une nouvelle manche avec un nouveau texte français (hôte uniquement)."""
    require_host(room, token)
    if room.status != "finished":
        raise RoomConflictError("La manche courante n'est pas terminée")
    room.text = pick_race_text(exclude=room.text)
    room.round_number += 1
    room.status = "waiting"
    for participant in room.participants:
        participant.cursor = 0
        participant.wpm = 0
        participant.accuracy = 100
        participant.finished_seconds = None
    return room


def compute_podium(room: RoomState) -> list[dict[str, object]]:
    """Calcule le podium ordonné par temps croissant puis WPM et précision décroissants."""
    finished = [p for p in room.participants if p.finished_seconds is not None]
    ordered = sorted(
        finished,
        key=lambda p: (
            p.finished_seconds if p.finished_seconds is not None else float("inf"),
            -p.wpm,
            -p.accuracy,
            p.pseudo.casefold(),
        ),
    )
    return [
        {
            "rank": index + 1,
            "pseudo": p.pseudo,
            "color": p.color,
            "wpm": p.wpm,
            "accuracy": p.accuracy,
            "finished_seconds": p.finished_seconds,
        }
        for index, p in enumerate(ordered)
    ]


def public_room_dict(room: RoomState) -> dict[str, object]:
    """Vue publique d'un salon : n'expose jamais aucun jeton de participant (C04)."""
    return {
        "code": room.code,
        "status": room.status,
        "text": room.text,
        "round_number": room.round_number,
        "participants": [
            {
                "pseudo": p.pseudo,
                "is_host": p.is_host,
                "color": p.color,
                "cursor": p.cursor,
                "wpm": p.wpm,
                "accuracy": p.accuracy,
                "finished_seconds": p.finished_seconds,
            }
            for p in room.participants
        ],
        "podium": compute_podium(room) if room.status == "finished" else [],
    }

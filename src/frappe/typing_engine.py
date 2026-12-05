"""Cœur pur du moteur de frappe : corpus français, calcul WPM/précision et règles de déblocage."""

from __future__ import annotations

from dataclasses import dataclass

MAX_PSEUDO_LENGTH = 20
MAX_WPM = 300


@dataclass(frozen=True)
class Stage:
    id: int
    title: str
    subtitle: str
    min_wpm: int
    min_accuracy: int
    text: str


@dataclass(frozen=True)
class AttemptEvaluation:
    wpm: int
    accuracy: int
    passed: bool
    unlocked_next: int | None


STAGES: tuple[Stage, ...] = (
    Stage(
        id=1,
        title="Mots courts",
        subtitle="Poser ses doigts sur la ligne de base",
        min_wpm=30,
        min_accuracy=92,
        text=(
            "le vent calme passe sur le sable clair puis le soir tombe sans bruit dans la rue calme"
        ),
    ),
    Stage(
        id=2,
        title="Rythme régulier",
        subtitle="Enchaîner sans hésiter entre les mots",
        min_wpm=40,
        min_accuracy=93,
        text=(
            "chaque touche trouve sa place quand le geste reste souple "
            "et régulier du début à la fin"
        ),
    ),
    Stage(
        id=3,
        title="Accents français",
        subtitle="Maîtriser é, è, ê, à, ç et œ en cadence",
        min_wpm=48,
        min_accuracy=94,
        text=(
            "à l'été, le garçon préfère le café serré près de la fenêtre "
            "où s'élève une légère brise"
        ),
    ),
    Stage(
        id=4,
        title="Ponctuation",
        subtitle="Virgules, tirets, guillemets et parenthèses",
        min_wpm=55,
        min_accuracy=95,
        text=(
            "Dès huit heures, l'atelier s'ouvre : clavier prêt, regard posé, "
            "pas une seconde de perdue."
        ),
    ),
    Stage(
        id=5,
        title="Phrases rapides",
        subtitle="Tenir la cadence sur un paragraphe soutenu",
        min_wpm=65,
        min_accuracy=95,
        text=(
            "La vitesse naît d'une lecture en avance de deux mots, "
            "jamais d'une crispation sur les touches."
        ),
    ),
    Stage(
        id=6,
        title="Défi final",
        subtitle="Précision chirurgicale à plein régime",
        min_wpm=75,
        min_accuracy=96,
        text=(
            "Sous la lampe froide de l'atelier, les caractères s'alignent au millimètre ; "
            "chaque frappe compte."
        ),
    ),
)

_STAGES_BY_ID: dict[int, Stage] = {stage.id: stage for stage in STAGES}


def list_stages() -> tuple[Stage, ...]:
    """Retourne les 6 paliers ordonnés du parcours solo."""
    return STAGES


def get_stage(stage_id: int) -> Stage | None:
    """Retourne le palier correspondant à stage_id, ou None s'il n'existe pas."""
    return _STAGES_BY_ID.get(stage_id)


def compute_wpm(correct_chars: int, elapsed_seconds: float) -> int:
    """Calcule la vitesse en mots de 5 caractères par minute."""
    if correct_chars <= 0 or elapsed_seconds <= 0:
        return 0
    return round((correct_chars / 5.0) / (elapsed_seconds / 60.0))


def compute_accuracy(correct_chars: int, total_typed: int) -> int:
    """Calcule la précision en pourcentage arrondi entre 0 et 100."""
    if total_typed <= 0:
        return 100
    clamped_correct = max(0, min(correct_chars, total_typed))
    return round((clamped_correct / total_typed) * 100)


def evaluate_attempt(
    stage: Stage,
    correct_chars: int,
    total_typed: int,
    elapsed_seconds: float,
) -> AttemptEvaluation:
    """Évalue une tentative solo et détermine le déblocage du palier suivant."""
    wpm = compute_wpm(correct_chars, elapsed_seconds)
    accuracy = compute_accuracy(correct_chars, total_typed)
    passed = wpm >= stage.min_wpm and accuracy >= stage.min_accuracy
    unlocked_next = stage.id + 1 if passed and stage.id < len(STAGES) else None
    return AttemptEvaluation(
        wpm=wpm,
        accuracy=accuracy,
        passed=passed,
        unlocked_next=unlocked_next,
    )


def validate_pseudo(pseudo: str) -> str:
    """Valide et nettoie un pseudo (1 à 20 caractères hors espaces en bordure)."""
    if not isinstance(pseudo, str):
        raise ValueError("Le pseudo doit être une chaîne de caractères")
    cleaned = pseudo.strip()
    if not cleaned:
        raise ValueError("Le pseudo est requis")
    if len(cleaned) > MAX_PSEUDO_LENGTH:
        raise ValueError(f"Le pseudo ne doit pas dépasser {MAX_PSEUDO_LENGTH} caractères")
    return cleaned


def validate_score_payload(
    stage_id: int, pseudo: str, wpm: int, accuracy: int
) -> tuple[Stage, str]:
    """Valide un envoi de score solo avant toute écriture en base."""
    stage = get_stage(stage_id)
    if stage is None:
        raise LookupError(f"Palier inconnu : {stage_id}")
    cleaned_pseudo = validate_pseudo(pseudo)
    if isinstance(wpm, bool) or not isinstance(wpm, int) or wpm < 0 or wpm > MAX_WPM:
        raise ValueError(f"Le WPM doit être un entier compris entre 0 et {MAX_WPM}")
    if isinstance(accuracy, bool) or not isinstance(accuracy, int) or not (0 <= accuracy <= 100):
        raise ValueError("La précision doit être un entier compris entre 0 et 100")
    return stage, cleaned_pseudo

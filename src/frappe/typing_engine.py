"""Cœur pur du moteur de frappe : corpus français aléatoire, calcul WPM/précision et validations."""

from __future__ import annotations

import secrets
from dataclasses import dataclass

MAX_PSEUDO_LENGTH = 20
MAX_WPM = 300
ALLOWED_DURATIONS: tuple[int, ...] = (15, 30, 60)

FRENCH_WORDS: tuple[str, ...] = (
    "atelier",
    "aurore",
    "avenir",
    "balcon",
    "bateau",
    "besoin",
    "billet",
    "branche",
    "brise",
    "bureau",
    "cadence",
    "cahier",
    "calme",
    "campagne",
    "carnet",
    "centre",
    "chaise",
    "chaleur",
    "champ",
    "chance",
    "chanson",
    "chaque",
    "chemin",
    "chute",
    "ciel",
    "clair",
    "clavier",
    "colline",
    "compte",
    "conseil",
    "corps",
    "couleur",
    "couloir",
    "courbe",
    "course",
    "crayon",
    "cuisine",
    "culture",
    "début",
    "défi",
    "délai",
    "demain",
    "départ",
    "dessin",
    "détail",
    "doigt",
    "doute",
    "écho",
    "école",
    "écran",
    "effort",
    "élan",
    "encre",
    "enfant",
    "époque",
    "équipe",
    "erreur",
    "escalier",
    "espace",
    "espoir",
    "esprit",
    "été",
    "étoile",
    "exemple",
    "façon",
    "famille",
    "fenêtre",
    "feuille",
    "figure",
    "flamme",
    "fleur",
    "fleuve",
    "force",
    "forêt",
    "forme",
    "frappe",
    "froid",
    "fruit",
    "garçon",
    "gare",
    "geste",
    "glace",
    "graine",
    "groupe",
    "guide",
    "hasard",
    "heure",
    "histoire",
    "hiver",
    "horizon",
    "idée",
    "image",
    "indice",
    "instant",
    "jardin",
    "jeudi",
    "jour",
    "journal",
    "lampe",
    "langue",
    "lecture",
    "légère",
    "lettre",
    "liberté",
    "ligne",
    "limite",
    "livre",
    "lumière",
    "lundi",
    "main",
    "maison",
    "manière",
    "marche",
    "matin",
    "mémoire",
    "message",
    "mesure",
    "métal",
    "mètre",
    "midi",
    "milieu",
    "minute",
    "modèle",
    "moment",
    "monde",
    "montagne",
    "moteur",
    "mouvement",
    "musique",
    "nature",
    "neige",
    "niveau",
    "nombre",
    "nuage",
    "nuit",
    "objet",
    "océan",
    "oiseau",
    "ombre",
    "ordre",
    "page",
    "papier",
    "parole",
    "partie",
    "passage",
    "pause",
    "paysage",
    "pensée",
    "pente",
    "phare",
    "phrase",
    "pierre",
    "place",
    "plaine",
    "pluie",
    "plume",
    "point",
    "pont",
    "porte",
    "port",
    "pouvoir",
    "précis",
    "présent",
    "preuve",
    "progrès",
    "projet",
    "quartier",
    "question",
    "racine",
    "raison",
    "rapide",
    "rayon",
    "record",
    "regard",
    "règle",
    "réponse",
    "repos",
    "réseau",
    "réveil",
    "rêve",
    "rivière",
    "roche",
    "route",
    "rythme",
    "sable",
    "saison",
    "salon",
    "score",
    "seconde",
    "secret",
    "semaine",
    "sentier",
    "signal",
    "silence",
    "simple",
    "soir",
    "soleil",
    "sommeil",
    "sommet",
    "souffle",
    "source",
    "sourire",
    "souvenir",
    "succès",
    "suite",
    "surface",
    "système",
    "table",
    "temps",
    "terrain",
    "terre",
    "texte",
    "tissu",
    "touche",
    "train",
    "travail",
    "travers",
    "vallée",
    "vague",
    "valeur",
    "vent",
    "vérité",
    "verre",
    "village",
    "visage",
    "vitesse",
    "voile",
    "voix",
    "voyage",
)

FRENCH_PUNCTUATED_SENTENCES: tuple[str, ...] = (
    "Dès huit heures, l'atelier s'ouvre : clavier prêt, regard posé, rien ne presse.",
    "La vitesse naît d'une lecture en avance de deux mots, jamais d'une crispation.",
    "Sous la lampe froide, les caractères s'alignent au millimètre ; chaque frappe compte.",
    "À l'été, une brise légère traverse la fenêtre ouverte sur la rue calme.",
    "Pourquoi accélérer avant de trouver son rythme ? La régularité finit toujours par gagner.",
    "Entre deux phrases, une virgule marque une respiration courte, nette et maîtrisée.",
    "Le train quitte la gare à l'heure exacte : les lumières défilent derrière la vitre.",
    "Quand les doigts gardent leurs repères, les accents tombent juste du premier coup.",
    "Sur la table en bois sombre, un carnet ouvert attend les premières notes du matin.",
    "Chaque erreur coûte deux touches ; mieux vaut viser juste que taper trop vite.",
    "Dans le silence du soir, le cliquetis régulier des touches donne la mesure du temps.",
    "L'horizon s'éclaircit après l'averse : l'air sent la pierre humide et le pin.",
    "Trente secondes suffisent pour sentir si le geste reste souple ou se crispe.",
    "Un bon départ ne sert à rien si l'attention décroche avant la dernière ligne.",
    "Les majuscules, les apostrophes et les points-virgules cassent la routine du clavier.",
    "Parfois, ralentir d'un cran permet de doubler sa précision dès la manche suivante.",
    "Sur le quai désert, le vent soulève quelques feuilles sèches près des bancs.",
    "Savoir s'arrêter une fraction de seconde évite souvent trois fautes d'affilée.",
    "Le café refroidit lentement pendant que le chronomètre égrène les dernières secondes.",
    "Lire calmement la suite du texte transforme l'effort en un mouvement continu.",
    "Au bout du couloir, la porte entrouverte laisse passer un mince filet de lumière.",
    "Qu'il s'agisse d'un essai bref ou d'une minute entière, la posture reste la même.",
    "Les chiffres ne mentent pas : la précision construit durablement la vitesse.",
    "Après quelques essais, les enchaînements difficiles deviennent presque naturels.",
    "Une phrase bien ponctuée oblige les deux mains à travailler en parfaite cadence.",
)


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
_SYS_RNG = secrets.SystemRandom()


def list_stages() -> tuple[Stage, ...]:
    """Retourne les 6 paliers ordonnés du parcours solo."""
    return STAGES


def get_stage(stage_id: int) -> Stage | None:
    """Retourne le palier correspondant à stage_id, ou None s'il n'existe pas."""
    return _STAGES_BY_ID.get(stage_id)


def validate_duration(duration: int) -> int:
    """Valide une durée autorisée (15, 30 ou 60 secondes)."""
    if (
        isinstance(duration, bool)
        or not isinstance(duration, int)
        or duration not in ALLOWED_DURATIONS
    ):
        raise ValueError("La durée doit être 15, 30 ou 60 secondes")
    return duration


def generate_solo_text(duration: int = 30, punctuation: bool = False) -> str:
    """Génère un texte français aléatoire différent à chaque appel pour le mode chronométré."""
    valid_duration = validate_duration(duration)
    target_words = {15: 32, 30: 55, 60: 95}[valid_duration]

    if punctuation:
        pool = list(FRENCH_PUNCTUATED_SENTENCES)
        _SYS_RNG.shuffle(pool)
        chosen: list[str] = []
        word_count = 0
        index = 0
        while word_count < target_words:
            if index >= len(pool):
                _SYS_RNG.shuffle(pool)
                index = 0
            sentence = pool[index]
            index += 1
            chosen.append(sentence)
            word_count += len(sentence.split())
        return " ".join(chosen)

    pool = list(FRENCH_WORDS)
    _SYS_RNG.shuffle(pool)
    words: list[str] = []
    index = 0
    previous = ""
    while len(words) < target_words:
        if index >= len(pool):
            _SYS_RNG.shuffle(pool)
            index = 0
        word = pool[index]
        index += 1
        if word == previous:
            continue
        words.append(word)
        previous = word
    return " ".join(words)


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


def validate_solo_score_payload(
    duration: int,
    punctuation: bool,
    pseudo: str,
    wpm: int,
    accuracy: int,
) -> tuple[int, bool, str]:
    """Valide un score du mode chronométré solo (15/30/60 s, avec ou sans ponctuation)."""
    valid_duration = validate_duration(duration)
    if not isinstance(punctuation, bool):
        raise ValueError("Le mode ponctuation doit être un booléen")
    cleaned_pseudo = validate_pseudo(pseudo)
    if isinstance(wpm, bool) or not isinstance(wpm, int) or wpm < 0 or wpm > MAX_WPM:
        raise ValueError(f"Le WPM doit être un entier compris entre 0 et {MAX_WPM}")
    if isinstance(accuracy, bool) or not isinstance(accuracy, int) or not (0 <= accuracy <= 100):
        raise ValueError("La précision doit être un entier compris entre 0 et 100")
    return valid_duration, punctuation, cleaned_pseudo

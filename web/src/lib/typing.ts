export const SOLO_DURATIONS = [15, 30, 60] as const;
export type SoloDuration = (typeof SOLO_DURATIONS)[number];

export interface TypingMetrics {
  correctChars: number;
  totalTyped: number;
  wpm: number;
  accuracy: number;
}

const LOCAL_FRENCH_WORDS: readonly string[] = [
  "atelier",
  "aurore",
  "avenir",
  "balcon",
  "bateau",
  "besoin",
  "branche",
  "brise",
  "bureau",
  "cadence",
  "cahier",
  "calme",
  "carnet",
  "centre",
  "chaise",
  "chaleur",
  "chance",
  "chaque",
  "chemin",
  "ciel",
  "clair",
  "clavier",
  "colline",
  "compte",
  "conseil",
  "couleur",
  "couloir",
  "courbe",
  "course",
  "crayon",
  "cuisine",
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
  "écran",
  "effort",
  "élan",
  "encre",
  "époque",
  "équipe",
  "erreur",
  "espace",
  "espoir",
  "esprit",
  "été",
  "étoile",
  "façon",
  "fenêtre",
  "feuille",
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
  "jour",
  "journal",
  "lampe",
  "langue",
  "lecture",
  "légère",
  "lettre",
  "liberté",
  "ligne",
  "livre",
  "lumière",
  "main",
  "maison",
  "marche",
  "matin",
  "mémoire",
  "message",
  "mesure",
  "métal",
  "midi",
  "minute",
  "modèle",
  "moment",
  "monde",
  "montagne",
  "musique",
  "nature",
  "neige",
  "nuage",
  "nuit",
  "océan",
  "oiseau",
  "ombre",
  "ordre",
  "page",
  "papier",
  "parole",
  "passage",
  "pause",
  "pensée",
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
  "précis",
  "présent",
  "preuve",
  "progrès",
  "projet",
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
  "sentier",
  "signal",
  "silence",
  "simple",
  "soir",
  "soleil",
  "sommet",
  "souffle",
  "source",
  "sourire",
  "succès",
  "suite",
  "surface",
  "table",
  "temps",
  "terre",
  "texte",
  "tissu",
  "touche",
  "train",
  "travail",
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
];

const LOCAL_PUNCTUATED_SENTENCES: readonly string[] = [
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
  "Les majuscules, les apostrophes et les points-virgules cassent la routine du clavier.",
  "Parfois, ralentir d'un cran permet de doubler sa précision dès la manche suivante.",
  "Le café refroidit lentement pendant que le chronomètre égrène les dernières secondes.",
  "Lire calmement la suite du texte transforme l'effort en un mouvement continu.",
  "Une phrase bien ponctuée oblige les deux mains à travailler en parfaite cadence.",
];

export function generateLocalSoloText(punctuation: boolean, wordTarget = 28): string {
  if (punctuation) {
    const pool = [...LOCAL_PUNCTUATED_SENTENCES];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const chosen: string[] = [];
    let count = 0;
    let idx = 0;
    while (count < wordTarget) {
      const sentence = pool[idx % pool.length];
      idx += 1;
      chosen.push(sentence);
      count += sentence.split(/\s+/).length;
    }
    return chosen.join(" ");
  }

  const pool = [...LOCAL_FRENCH_WORDS];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const words: string[] = [];
  let idx = 0;
  let prev = "";
  while (words.length < wordTarget) {
    const pick = pool[idx % pool.length];
    idx += 1;
    if (pick === prev) {
      continue;
    }
    words.push(pick);
    prev = pick;
  }
  return words.join(" ");
}

export function splitIntoBlocks(fullText: string, wordsPerBlock = 28): string[] {
  const words = fullText.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [""];
  }
  const blocks: string[] = [];
  for (let i = 0; i < words.length; i += wordsPerBlock) {
    blocks.push(words.slice(i, i + wordsPerBlock).join(" "));
  }
  return blocks;
}

export function countCorrectChars(target: string, typed: string): number {
  let correct = 0;
  for (let i = 0; i < typed.length && i < target.length; i += 1) {
    if (typed[i] === target[i]) {
      correct += 1;
    }
  }
  return correct;
}

export function computeMetricsFromCounts(
  correctChars: number,
  totalTyped: number,
  elapsedSeconds: number,
): TypingMetrics {
  const accuracy = totalTyped === 0 ? 100 : Math.round((correctChars / totalTyped) * 100);
  const wpm =
    elapsedSeconds <= 0 || correctChars === 0
      ? 0
      : Math.round((correctChars / 5) / (elapsedSeconds / 60));

  return { correctChars, totalTyped, wpm, accuracy };
}

export function computeMetrics(
  target: string,
  typed: string,
  elapsedSeconds: number,
): TypingMetrics {
  return computeMetricsFromCounts(countCorrectChars(target, typed), typed.length, elapsedSeconds);
}

export function formatChrono(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const PSEUDO_KEY = "frappe:pseudo";

export function readStoredPseudo(): string {
  try {
    return window.localStorage.getItem(PSEUDO_KEY) || "Camille";
  } catch {
    return "Camille";
  }
}

export function writeStoredPseudo(pseudo: string): void {
  try {
    window.localStorage.setItem(PSEUDO_KEY, pseudo);
  } catch {
    // Stockage indisponible (mode privé restreint).
  }
}

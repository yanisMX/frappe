export interface SoloStage {
  id: number;
  title: string;
  subtitle: string;
  minWpm: number;
  minAccuracy: number;
  text: string;
  bestWpm: number | null;
  bestPseudo: string | null;
}

export type CursorColor = "amber" | "teal" | "coral";

export interface MockRacer {
  id: string;
  pseudo: string;
  isHost: boolean;
  isLocal?: boolean;
  color: CursorColor;
  cursor: number;
  wpm: number;
  accuracy: number;
  finishedSeconds: number | null;
}

export const SOLO_STAGES: SoloStage[] = [
  {
    id: 1,
    title: "Mots courts",
    subtitle: "Poser ses doigts sur la ligne de base",
    minWpm: 30,
    minAccuracy: 92,
    text: "le vent calme passe sur le sable clair puis le soir tombe sans bruit dans la rue calme",
    bestWpm: 54,
    bestPseudo: "Léna",
  },
  {
    id: 2,
    title: "Rythme régulier",
    subtitle: "Enchaîner sans hésiter entre les mots",
    minWpm: 40,
    minAccuracy: 93,
    text: "chaque touche trouve sa place quand le geste reste souple et régulier du début à la fin",
    bestWpm: 61,
    bestPseudo: "Théo",
  },
  {
    id: 3,
    title: "Accents français",
    subtitle: "Maîtriser é, è, ê, à, ç et œ en cadence",
    minWpm: 48,
    minAccuracy: 94,
    text: "à l'été, le garçon préfère le café serré près de la fenêtre où s'élève une légère brise",
    bestWpm: null,
    bestPseudo: null,
  },
  {
    id: 4,
    title: "Ponctuation",
    subtitle: "Virgules, tirets, guillemets et parenthèses",
    minWpm: 55,
    minAccuracy: 95,
    text: "Dès huit heures, l'atelier s'ouvre : clavier prêt, regard posé, pas une seconde de perdue.",
    bestWpm: null,
    bestPseudo: null,
  },
  {
    id: 5,
    title: "Phrases rapides",
    subtitle: "Tenir la cadence sur un paragraphe soutenu",
    minWpm: 65,
    minAccuracy: 95,
    text: "La vitesse naît d'une lecture en avance de deux mots, jamais d'une crispation sur les touches.",
    bestWpm: null,
    bestPseudo: null,
  },
  {
    id: 6,
    title: "Défi final",
    subtitle: "Précision chirurgicale à plein régime",
    minWpm: 75,
    minAccuracy: 96,
    text: "Sous la lampe froide de l'atelier, les caractères s'alignent au millimètre ; chaque frappe compte.",
    bestWpm: null,
    bestPseudo: null,
  },
];

export const DEMO_ROOM_CODE = "DEMO01";

export const DEMO_RACE_TEXT =
  "Sur le clavier mécanique, chaque touche répond sans délai. Les regards restent fixes sur la ligne suivante pendant que les curseurs adverses glissent au fil des mots français, précis et réguliers jusqu'au point final.";

export const DEMO_LOCAL_INITIAL_TYPED =
  "Sur le clavier mécanique, chaque touche répond sans délai. Les regards restent fixes sur ";

export const DEMO_RACERS: MockRacer[] = [
  {
    id: "camille",
    pseudo: "Camille",
    isHost: true,
    isLocal: true,
    color: "amber",
    cursor: DEMO_LOCAL_INITIAL_TYPED.length,
    wpm: 64,
    accuracy: 98,
    finishedSeconds: null,
  },
  {
    id: "lena",
    pseudo: "Léna",
    isHost: false,
    color: "teal",
    cursor: 132,
    wpm: 76,
    accuracy: 99,
    finishedSeconds: null,
  },
  {
    id: "theo",
    pseudo: "Théo",
    isHost: false,
    color: "coral",
    cursor: 63,
    wpm: 58,
    accuracy: 96,
    finishedSeconds: null,
  },
];

export const DEMO_PODIUM: MockRacer[] = [
  {
    id: "lena",
    pseudo: "Léna",
    isHost: false,
    color: "teal",
    cursor: DEMO_RACE_TEXT.length,
    wpm: 78,
    accuracy: 99,
    finishedSeconds: 31.4,
  },
  {
    id: "camille",
    pseudo: "Camille",
    isHost: true,
    isLocal: true,
    color: "amber",
    cursor: DEMO_RACE_TEXT.length,
    wpm: 69,
    accuracy: 98,
    finishedSeconds: 35.6,
  },
  {
    id: "theo",
    pseudo: "Théo",
    isHost: false,
    color: "coral",
    cursor: DEMO_RACE_TEXT.length,
    wpm: 61,
    accuracy: 95,
    finishedSeconds: 40.2,
  },
];

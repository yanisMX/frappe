import type { CursorColor } from "@/data/mockData";
import type { SoloDuration } from "@/lib/typing";

export interface ApiBestScore {
  wpm: number;
  accuracy: number;
  pseudo: string;
}

export interface ApiSoloTextResponse {
  duration: SoloDuration;
  punctuation: boolean;
  text: string;
  best_score: ApiBestScore | null;
}

export interface SubmitSoloScoreResponse {
  duration: SoloDuration;
  punctuation: boolean;
  pseudo: string;
  wpm: number;
  accuracy: number;
  is_new_record: boolean;
  best_wpm: number;
}

export interface ApiStage {
  id: number;
  title: string;
  subtitle: string;
  min_wpm: number;
  min_accuracy: number;
  text: string;
  best_score: ApiBestScore | null;
}

export interface SubmitScoreResponse {
  stage_id: number;
  pseudo: string;
  wpm: number;
  accuracy: number;
  is_new_record: boolean;
  best_wpm: number;
}

export type RoomStatus = "waiting" | "countdown" | "running" | "finished";

export interface ApiRoomParticipant {
  pseudo: string;
  is_host: boolean;
  color: CursorColor;
  cursor: number;
  wpm: number;
  accuracy: number;
  finished_seconds: number | null;
}

export interface ApiPodiumEntry {
  rank: number;
  pseudo: string;
  color: CursorColor;
  wpm: number;
  accuracy: number;
  finished_seconds: number;
}

export interface ApiRoom {
  code: string;
  status: RoomStatus;
  text: string;
  round_number: number;
  participants: ApiRoomParticipant[];
  podium: ApiPodiumEntry[];
}

export interface RoomSession {
  code: string;
  token: string;
  pseudo: string;
  isHost: boolean;
  initialRoom?: ApiRoom;
}

export interface RoomJoinResponse {
  code: string;
  player_token: string;
  room: ApiRoom;
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string };
    if (typeof body.detail === "string" && body.detail) {
      return body.detail;
    }
  } catch {
    // Corps non JSON.
  }
  return fallback;
}

export async function fetchSoloText(
  duration: SoloDuration,
  punctuation: boolean,
): Promise<ApiSoloTextResponse> {
  const params = new URLSearchParams({
    duration: String(duration),
    punctuation: String(punctuation),
  });
  const response = await fetch(`/api/solo/text?${params.toString()}`, {
    credentials: "same-origin",
  });
  if (!response.ok) {
    throw new Error(`Impossible de charger les mots (${response.status})`);
  }
  return (await response.json()) as ApiSoloTextResponse;
}

export async function submitSoloScore(payload: {
  duration: SoloDuration;
  punctuation: boolean;
  pseudo: string;
  wpm: number;
  accuracy: number;
}): Promise<SubmitSoloScoreResponse> {
  const response = await fetch("/api/solo/scores", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Impossible d'enregistrer le score (${response.status})`);
  }
  return (await response.json()) as SubmitSoloScoreResponse;
}

export async function fetchStages(): Promise<ApiStage[]> {
  const response = await fetch("/api/stages", {
    credentials: "same-origin",
  });
  if (!response.ok) {
    throw new Error(`Impossible de charger les paliers (${response.status})`);
  }
  const data = (await response.json()) as { stages: ApiStage[] };
  return data.stages;
}

export async function submitStageScore(
  stageId: number,
  payload: { pseudo: string; wpm: number; accuracy: number },
): Promise<SubmitScoreResponse> {
  const response = await fetch(`/api/stages/${stageId}/scores`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Impossible d'enregistrer le score (${response.status})`);
  }
  return (await response.json()) as SubmitScoreResponse;
}

export async function createRoom(pseudo: string): Promise<RoomJoinResponse> {
  const response = await fetch("/api/rooms", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pseudo }),
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "Impossible de créer le salon"));
  }
  return (await response.json()) as RoomJoinResponse;
}

export async function fetchRoom(code: string): Promise<ApiRoom> {
  const normalized = code.trim().toUpperCase();
  const response = await fetch(`/api/rooms/${encodeURIComponent(normalized)}`, {
    credentials: "same-origin",
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "Salon introuvable"));
  }
  return (await response.json()) as ApiRoom;
}

export async function joinRoom(code: string, pseudo: string): Promise<RoomJoinResponse> {
  const normalized = code.trim().toUpperCase();
  const response = await fetch(`/api/rooms/${encodeURIComponent(normalized)}/join`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pseudo }),
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "Impossible de rejoindre ce salon"));
  }
  return (await response.json()) as RoomJoinResponse;
}

export async function startRoom(code: string, token: string): Promise<ApiRoom> {
  const normalized = code.trim().toUpperCase();
  const response = await fetch(`/api/rooms/${encodeURIComponent(normalized)}/start`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "X-Player-Token": token },
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "Impossible de lancer la course"));
  }
  return (await response.json()) as ApiRoom;
}

export async function finishRoom(
  code: string,
  token: string,
  payload: { wpm: number; accuracy: number; elapsed_seconds: number },
): Promise<ApiRoom> {
  const normalized = code.trim().toUpperCase();
  const response = await fetch(`/api/rooms/${encodeURIComponent(normalized)}/finish`, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-Player-Token": token,
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "Impossible d'enregistrer le résultat"));
  }
  return (await response.json()) as ApiRoom;
}

export async function restartRoom(code: string, token: string): Promise<ApiRoom> {
  const normalized = code.trim().toUpperCase();
  const response = await fetch(`/api/rooms/${encodeURIComponent(normalized)}/restart`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "X-Player-Token": token },
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response, "Impossible d'ouvrir une nouvelle manche"));
  }
  return (await response.json()) as ApiRoom;
}

export function buildRoomWsUrl(code: string, token: string): string {
  const normalized = code.trim().toUpperCase();
  const encodedCode = encodeURIComponent(normalized);
  const encodedToken = encodeURIComponent(token);
  if (window.location.port === "5173") {
    return `ws://127.0.0.1:8000/api/rooms/${encodedCode}/ws?token=${encodedToken}`;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/api/rooms/${encodedCode}/ws?token=${encodedToken}`;
}

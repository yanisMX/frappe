export interface ApiBestScore {
  wpm: number;
  accuracy: number;
  pseudo: string;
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

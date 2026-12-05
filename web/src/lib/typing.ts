export interface TypingMetrics {
  correctChars: number;
  totalTyped: number;
  wpm: number;
  accuracy: number;
}

export function computeMetrics(
  target: string,
  typed: string,
  elapsedSeconds: number,
): TypingMetrics {
  const totalTyped = typed.length;
  let correctChars = 0;
  for (let i = 0; i < totalTyped && i < target.length; i += 1) {
    if (typed[i] === target[i]) {
      correctChars += 1;
    }
  }
  const accuracy = totalTyped === 0 ? 100 : Math.round((correctChars / totalTyped) * 100);
  const wpm =
    elapsedSeconds <= 0 || correctChars === 0
      ? 0
      : Math.round((correctChars / 5) / (elapsedSeconds / 60));

  return { correctChars, totalTyped, wpm, accuracy };
}

export function formatChrono(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const PSEUDO_KEY = "frappe:pseudo";
const UNLOCKED_KEY = "frappe:unlocked-stage";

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

export function readUnlockedStage(): number {
  try {
    const raw = window.localStorage.getItem(UNLOCKED_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 1;
    return Number.isFinite(parsed) && parsed >= 1 && parsed <= 6 ? parsed : 1;
  } catch {
    return 1;
  }
}

export function writeUnlockedStage(stageId: number): void {
  try {
    window.localStorage.setItem(UNLOCKED_KEY, String(stageId));
  } catch {
    // Stockage indisponible.
  }
}

import { Check, Lock, RotateCcw, User } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";

import { TypingStage } from "@/components/TypingStage";
import { Button } from "@/components/ui/button";
import { SOLO_STAGES, type SoloStage } from "@/data/mockData";
import { type ApiStage, fetchStages, submitStageScore } from "@/lib/api";
import {
  computeMetrics,
  formatChrono,
  readStoredPseudo,
  readUnlockedStage,
  writeStoredPseudo,
  writeUnlockedStage,
} from "@/lib/typing";
import { cn } from "@/lib/utils";

interface RunOutcome {
  passed: boolean;
  wpm: number;
  accuracy: number;
  elapsedSeconds: number;
  unlockedNext: number | null;
}

function mapApiStage(stage: ApiStage): SoloStage {
  return {
    id: stage.id,
    title: stage.title,
    subtitle: stage.subtitle,
    minWpm: stage.min_wpm,
    minAccuracy: stage.min_accuracy,
    text: stage.text,
    bestWpm: stage.best_score?.wpm ?? null,
    bestPseudo: stage.best_score?.pseudo ?? null,
  };
}

export function SoloPage() {
  const [pseudo, setPseudo] = useState<string>(() => readStoredPseudo());
  const [stages, setStages] = useState<SoloStage[]>(SOLO_STAGES);
  const [unlockedStage, setUnlockedStage] = useState<number>(() => readUnlockedStage());
  const [activeStageId, setActiveStageId] = useState<number>(1);
  const [typed, setTyped] = useState<string>("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [outcome, setOutcome] = useState<RunOutcome | null>(null);

  useEffect(() => {
    let active = true;
    fetchStages()
      .then((apiStages) => {
        if (active && apiStages.length > 0) {
          setStages(apiStages.map(mapApiStage));
        }
      })
      .catch(() => {
        // Garde le corpus local si l'API n'est pas joignable (ex. mode aperçu statique).
      });
    return () => {
      active = false;
    };
  }, []);

  const activeStage = stages.find((stage) => stage.id === activeStageId) ?? stages[0];
  const isRunning = startedAt !== null && outcome === null;

  useEffect(() => {
    if (!isRunning || startedAt === null) {
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((performance.now() - startedAt) / 1000);
    }, 100);
    return () => window.clearInterval(timer);
  }, [isRunning, startedAt]);

  const metrics = computeMetrics(activeStage.text, typed, elapsedSeconds);
  const hasStarted = typed.length > 0;

  function resetRun() {
    setTyped("");
    setStartedAt(null);
    setElapsedSeconds(0);
    setOutcome(null);
  }

  function selectStage(stageId: number) {
    if (stageId > unlockedStage) {
      return;
    }
    setActiveStageId(stageId);
    setTyped("");
    setStartedAt(null);
    setElapsedSeconds(0);
    setOutcome(null);
  }

  function handlePseudoChange(next: string) {
    setPseudo(next);
    writeStoredPseudo(next);
  }

  function handleTypingChange(nextTyped: string) {
    if (outcome !== null) {
      return;
    }
    let effectiveStart = startedAt;
    if (effectiveStart === null && nextTyped.length > 0) {
      effectiveStart = performance.now();
      setStartedAt(effectiveStart);
    }
    setTyped(nextTyped);

    if (nextTyped.length >= activeStage.text.length && effectiveStart !== null) {
      const finalSeconds = Math.max(0.25, (performance.now() - effectiveStart) / 1000);
      setElapsedSeconds(finalSeconds);
      const finalMetrics = computeMetrics(activeStage.text, nextTyped, finalSeconds);
      const boundedWpm = Math.min(300, finalMetrics.wpm);
      const passed =
        boundedWpm >= activeStage.minWpm &&
        finalMetrics.accuracy >= activeStage.minAccuracy;

      let unlockedNext: number | null = null;
      if (passed && activeStage.id < stages.length && activeStage.id + 1 > unlockedStage) {
        unlockedNext = activeStage.id + 1;
        setUnlockedStage(unlockedNext);
        writeUnlockedStage(unlockedNext);
      }

      if (passed) {
        const cleanPseudo = pseudo.trim() || "Anonyme";
        submitStageScore(activeStage.id, {
          pseudo: cleanPseudo,
          wpm: boundedWpm,
          accuracy: finalMetrics.accuracy,
        })
          .then((saved) => {
            setStages((prev) =>
              prev.map((stage) => {
                if (stage.id !== activeStage.id) {
                  return stage;
                }
                if (saved.is_new_record || stage.bestWpm === null) {
                  return {
                    ...stage,
                    bestWpm: saved.best_wpm,
                    bestPseudo: saved.pseudo,
                  };
                }
                return stage;
              }),
            );
          })
          .catch(() => {
            // Erreur réseau silencieuse : la progression locale reste enregistrée.
          });
      }

      setOutcome({
        passed,
        wpm: boundedWpm,
        accuracy: finalMetrics.accuracy,
        elapsedSeconds: finalSeconds,
        unlockedNext,
      });
    }
  }

  return (
    <motion.section
      className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-10 sm:py-12"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-medium tracking-[-0.02em] text-foreground sm:text-3xl">
            Parcours de frappe
          </h1>
          <p className="text-sm text-secondary">
            Six paliers en français pour travailler la régularité et la vitesse au clavier
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="solo-pseudo" className="flex items-center gap-2 text-sm text-secondary">
            <User className="h-4 w-4 text-muted" strokeWidth={1.5} aria-hidden="true" />
            <span>Pseudo</span>
          </label>
          <input
            id="solo-pseudo"
            type="text"
            value={pseudo}
            maxLength={20}
            onChange={(event) => handlePseudoChange(event.target.value)}
            placeholder="Votre pseudo"
            className="h-9 w-40 rounded-lg border border-[color:var(--color-border-strong)] bg-surface px-3 text-sm text-foreground placeholder:text-muted transition-colors duration-150 focus:border-primary"
          />
        </div>
      </div>

      <nav aria-label="Paliers du parcours solo">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {stages.map((stage) => {
            const isUnlocked = stage.id <= unlockedStage;
            const isActive = stage.id === activeStage.id;
            const isCompleted = stage.id < unlockedStage;

            return (
              <li key={stage.id}>
                <button
                  type="button"
                  disabled={!isUnlocked}
                  aria-current={isActive ? "step" : undefined}
                  onClick={() => selectStage(stage.id)}
                  className={cn(
                    "flex h-full w-full flex-col justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors duration-150",
                    isActive && "border-primary/70 bg-surface-raised text-foreground",
                    !isActive &&
                      isUnlocked &&
                      "border-[color:var(--color-border)] bg-surface text-foreground hover:border-[color:var(--color-border-strong)] hover:bg-surface-raised cursor-pointer",
                    !isUnlocked &&
                      "border-[color:var(--color-border)] bg-background text-muted cursor-not-allowed opacity-75",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        "font-mono text-xs tabular-nums",
                        isActive ? "text-primary" : "text-secondary",
                      )}
                    >
                      Palier {stage.id}
                    </span>
                    {isCompleted ? (
                      <Check
                        className="h-3.5 w-3.5 text-primary"
                        strokeWidth={1.75}
                        aria-label="Débloqué"
                      />
                    ) : !isUnlocked ? (
                      <Lock
                        className="h-3.5 w-3.5 text-muted"
                        strokeWidth={1.5}
                        aria-label="Verrouillé"
                      />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                    )}
                  </div>

                  <div className="space-y-1">
                    <p className="text-sm font-medium leading-snug">{stage.title}</p>
                    <p className="font-mono text-xs tabular-nums text-secondary">
                      {stage.minWpm} WPM · {stage.minAccuracy} %
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="flex flex-col gap-6 pt-2">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h2 className="text-base font-medium text-foreground">
              {activeStage.title}
              <span className="ml-2 font-normal text-secondary">— {activeStage.subtitle}</span>
            </h2>
            <p className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-xs tabular-nums text-secondary">
              <span>
                Seuil requis : {activeStage.minWpm} WPM et {activeStage.minAccuracy}&#160;%
              </span>
              {activeStage.bestWpm !== null && (
                <span className="text-muted">
                  Record : {activeStage.bestWpm} WPM ({activeStage.bestPseudo})
                </span>
              )}
            </p>
          </div>

          <dl className="flex items-baseline gap-8">
            <div className="flex flex-col items-end">
              <dt className="text-xs text-secondary">WPM</dt>
              <dd
                className={cn(
                  "font-mono text-3xl font-medium leading-none tabular-nums transition-colors duration-150",
                  hasStarted ? "text-primary" : "text-secondary",
                )}
              >
                {hasStarted ? metrics.wpm : 0}
              </dd>
            </div>
            <div className="flex flex-col items-end">
              <dt className="text-xs text-secondary">Précision</dt>
              <dd className="font-mono text-2xl font-normal leading-none tabular-nums text-foreground">
                {hasStarted ? `${metrics.accuracy} %` : "—"}
              </dd>
            </div>
            <div className="flex flex-col items-end">
              <dt className="text-xs text-secondary">Temps</dt>
              <dd className="font-mono text-2xl font-normal leading-none tabular-nums text-secondary">
                {formatChrono(elapsedSeconds)}
              </dd>
            </div>
          </dl>
        </div>

        <TypingStage
          text={activeStage.text}
          typed={typed}
          onChange={handleTypingChange}
          onRestart={resetRun}
          disabled={outcome !== null}
          label={`Zone de frappe du palier ${activeStage.id} : ${activeStage.title}`}
        />

        <div
          aria-live="polite"
          className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
        >
          {outcome === null ? (
            <p className="flex flex-wrap items-center gap-3 text-xs text-secondary">
              <span>
                {hasStarted
                  ? "Frappe en cours"
                  : "Le compteur WPM reste immobile jusqu'à la première touche"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-muted">
                <kbd className="rounded border border-[color:var(--color-border-strong)] bg-surface px-1.5 py-0.5 font-mono text-[11px] text-secondary">
                  Échap
                </kbd>
                <span>Recommencer</span>
              </span>
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <p className="text-sm font-medium text-foreground">
                {outcome.passed
                  ? outcome.unlockedNext !== null
                    ? `Palier validé — palier ${outcome.unlockedNext} débloqué`
                    : "Palier validé"
                  : `Seuil non atteint (${activeStage.minWpm} WPM et ${activeStage.minAccuracy} % requis)`}
              </p>
              {outcome.passed && activeStage.id < stages.length && (
                <Button size="sm" onClick={() => selectStage(activeStage.id + 1)}>
                  Palier suivant
                </Button>
              )}
            </div>
          )}

          <Button variant="ghost" size="sm" onClick={resetRun}>
            <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Recommencer</span>
          </Button>
        </div>
      </div>
    </motion.section>
  );
}

import { Quote, RotateCcw, User } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { TypingStage } from "@/components/TypingStage";
import { Button } from "@/components/ui/button";
import { type ApiBestScore, fetchSoloText, submitSoloScore } from "@/lib/api";
import {
  computeMetricsFromCounts,
  countCorrectChars,
  formatChrono,
  generateLocalSoloText,
  readStoredPseudo,
  SOLO_DURATIONS,
  type SoloDuration,
  splitIntoBlocks,
  writeStoredPseudo,
} from "@/lib/typing";
import { cn } from "@/lib/utils";

interface RunSummary {
  wpm: number;
  accuracy: number;
  correctChars: number;
  isNewRecord: boolean;
}

export function SoloPage() {
  const [pseudo, setPseudo] = useState<string>(() => readStoredPseudo());
  const [duration, setDuration] = useState<SoloDuration>(30);
  const [punctuation, setPunctuation] = useState<boolean>(false);
  const [blocks, setBlocks] = useState<string[]>(() => [generateLocalSoloText(false, 28)]);
  const [blockIndex, setBlockIndex] = useState<number>(0);
  const [typed, setTyped] = useState<string>("");
  const [bankedCorrect, setBankedCorrect] = useState<number>(0);
  const [bankedTotal, setBankedTotal] = useState<number>(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [bestScore, setBestScore] = useState<ApiBestScore | null>(null);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const runStateRef = useRef({
    bankedCorrect: 0,
    bankedTotal: 0,
    typed: "",
    currentText: "",
    pseudo: "",
    duration: 30 as SoloDuration,
    punctuation: false,
    finished: false,
  });

  const currentText = blocks[blockIndex] ?? blocks[0] ?? "";
  const isRunning = startedAt !== null && summary === null;
  const hasStarted = startedAt !== null || typed.length > 0;

  runStateRef.current = {
    bankedCorrect,
    bankedTotal,
    typed,
    currentText,
    pseudo,
    duration,
    punctuation,
    finished: summary !== null,
  };

  useEffect(() => {
    let active = true;
    fetchSoloText(duration, punctuation)
      .then((data) => {
        if (!active) {
          return;
        }
        const nextBlocks = splitIntoBlocks(data.text, 28);
        setBlocks(nextBlocks);
        setBlockIndex(0);
        setBestScore(data.best_score);
      })
      .catch(() => {
        // Mode aperçu statique sans backend : garde le texte aléatoire local.
      });
    return () => {
      active = false;
    };
  }, [duration, punctuation, reloadNonce]);

  useEffect(() => {
    if (!isRunning || startedAt === null) {
      return;
    }
    const timer = window.setInterval(() => {
      const elapsed = (performance.now() - startedAt) / 1000;
      if (elapsed >= duration) {
        window.clearInterval(timer);
        const snap = runStateRef.current;
        if (snap.finished) {
          return;
        }
        setElapsedSeconds(duration);
        const totalCorrect = snap.bankedCorrect + countCorrectChars(snap.currentText, snap.typed);
        const totalTyped = snap.bankedTotal + snap.typed.length;
        const finalMetrics = computeMetricsFromCounts(totalCorrect, totalTyped, snap.duration);
        const boundedWpm = Math.min(300, finalMetrics.wpm);
        setSummary({
          wpm: boundedWpm,
          accuracy: finalMetrics.accuracy,
          correctChars: totalCorrect,
          isNewRecord: false,
        });

        if (totalTyped > 0) {
          const cleanPseudo = snap.pseudo.trim() || "Anonyme";
          submitSoloScore({
            duration: snap.duration,
            punctuation: snap.punctuation,
            pseudo: cleanPseudo,
            wpm: boundedWpm,
            accuracy: finalMetrics.accuracy,
          })
            .then((saved) => {
              setSummary((prev) =>
                prev ? { ...prev, isNewRecord: saved.is_new_record } : prev,
              );
              if (saved.is_new_record) {
                setBestScore({
                  wpm: saved.best_wpm,
                  accuracy: saved.accuracy,
                  pseudo: saved.pseudo,
                });
              }
            })
            .catch(() => {
              // Erreur réseau silencieuse : le résultat reste affiché.
            });
        }
      } else {
        setElapsedSeconds(elapsed);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [isRunning, startedAt, duration]);

  function startFreshSession(nextDuration: SoloDuration, nextPunctuation: boolean) {
    setDuration(nextDuration);
    setPunctuation(nextPunctuation);
    setBlocks([generateLocalSoloText(nextPunctuation, 28)]);
    setBlockIndex(0);
    setTyped("");
    setBankedCorrect(0);
    setBankedTotal(0);
    setStartedAt(null);
    setElapsedSeconds(0);
    setSummary(null);
    setReloadNonce((prev) => prev + 1);
  }

  function handlePseudoChange(next: string) {
    setPseudo(next);
    writeStoredPseudo(next);
  }

  function handleTypingChange(nextTyped: string) {
    if (summary !== null) {
      return;
    }
    if (startedAt === null && nextTyped.length > 0) {
      setStartedAt(performance.now());
    }

    if (nextTyped.length >= currentText.length && currentText.length > 0) {
      const addedCorrect = countCorrectChars(currentText, nextTyped);
      setBankedCorrect((prev) => prev + addedCorrect);
      setBankedTotal((prev) => prev + nextTyped.length);
      setTyped("");
      if (blockIndex + 1 < blocks.length) {
        setBlockIndex((prev) => prev + 1);
      } else {
        const extraBlock = generateLocalSoloText(punctuation, 28);
        setBlocks((prev) => [...prev, extraBlock]);
        setBlockIndex((prev) => prev + 1);
      }
      return;
    }

    setTyped(nextTyped);
  }

  const currentCorrect = bankedCorrect + countCorrectChars(currentText, typed);
  const currentTotal = bankedTotal + typed.length;
  const metrics = computeMetricsFromCounts(
    currentCorrect,
    currentTotal,
    Math.max(0.25, elapsedSeconds),
  );
  const remainingSeconds = Math.max(0, duration - elapsedSeconds);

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
            Frappe chronométrée
          </h1>
          <p className="text-sm text-secondary">
            Nouveaux mots français à chaque rafraîchissement, mode libre ou ponctuation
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

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex w-fit flex-wrap items-center gap-1 rounded-lg border border-[color:var(--color-border)] bg-surface p-1">
          <div role="group" aria-label="Durée de la partie" className="inline-flex items-center gap-1">
            {SOLO_DURATIONS.map((sec) => {
              const active = duration === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  aria-pressed={active}
                  onClick={() => startFreshSession(sec, punctuation)}
                  className={cn(
                    "rounded-md px-3 py-1.5 font-mono text-xs font-medium tabular-nums transition-colors duration-150 cursor-pointer",
                    active
                      ? "bg-surface-raised text-primary"
                      : "text-secondary hover:text-foreground",
                  )}
                >
                  {sec}&#160;s
                </button>
              );
            })}
          </div>

          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px bg-[color:var(--color-border-strong)]"
          />

          <button
            type="button"
            aria-pressed={punctuation}
            onClick={() => startFreshSession(duration, !punctuation)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer",
              punctuation
                ? "bg-surface-raised text-primary"
                : "text-secondary hover:text-foreground",
            )}
          >
            <Quote className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Ponctuation</span>
          </button>
        </div>

        <p className="font-mono text-xs tabular-nums text-secondary">
          {bestScore !== null
            ? `Record ${duration}\u00A0s${punctuation ? " · ponctuation" : ""} : ${bestScore.wpm} WPM (${bestScore.pseudo})`
            : `Aucun record sur ${duration}\u00A0s${punctuation ? " · ponctuation" : ""}`}
        </p>
      </div>

      <div className="flex flex-col gap-6 pt-1">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="flex flex-col">
            <span className="text-xs text-secondary">Temps restant</span>
            <span
              className={cn(
                "font-mono text-3xl font-medium leading-none tabular-nums transition-colors duration-150",
                isRunning ? "text-primary" : "text-secondary",
              )}
            >
              {formatChrono(Math.ceil(remainingSeconds))}
            </span>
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
                {summary !== null ? summary.wpm : hasStarted ? metrics.wpm : 0}
              </dd>
            </div>
            <div className="flex flex-col items-end">
              <dt className="text-xs text-secondary">Précision</dt>
              <dd className="font-mono text-2xl font-normal leading-none tabular-nums text-foreground">
                {summary !== null
                  ? `${summary.accuracy}\u00A0%`
                  : hasStarted
                    ? `${metrics.accuracy}\u00A0%`
                    : "—"}
              </dd>
            </div>
          </dl>
        </div>

        <TypingStage
          text={currentText}
          typed={typed}
          onChange={handleTypingChange}
          onRestart={() => startFreshSession(duration, punctuation)}
          disabled={summary !== null}
          label={`Zone de frappe chronométrée ${duration} secondes${punctuation ? " avec ponctuation" : ""}`}
        />

        <div
          aria-live="polite"
          className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
        >
          {summary === null ? (
            <p className="flex flex-wrap items-center gap-3 text-xs text-secondary">
              <span>
                {hasStarted
                  ? "Frappe en cours"
                  : "Le chronomètre et le compteur WPM restent immobiles jusqu'à la première touche"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-muted">
                <kbd className="rounded border border-[color:var(--color-border-strong)] bg-surface px-1.5 py-0.5 font-mono text-[11px] text-secondary">
                  Échap
                </kbd>
                <span>Nouveaux mots</span>
              </span>
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <p className="text-sm font-medium text-foreground">
                Manche terminée : {summary.wpm} WPM · {summary.accuracy}&#160;% ·{" "}
                {summary.correctChars} caractères justes
                {summary.isNewRecord ? " — Nouveau record" : ""}
              </p>
              <Button size="sm" onClick={() => startFreshSession(duration, punctuation)}>
                Nouvelle partie
              </Button>
            </div>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => startFreshSession(duration, punctuation)}
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Nouveaux mots</span>
          </Button>
        </div>
      </div>
    </motion.section>
  );
}

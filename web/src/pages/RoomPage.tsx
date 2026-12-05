import { Check, Copy, Play, RotateCcw, Users } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";

import { TypingStage } from "@/components/TypingStage";
import { Button } from "@/components/ui/button";
import {
  type CursorColor,
  DEMO_LOCAL_INITIAL_TYPED,
  DEMO_PODIUM,
  DEMO_RACERS,
  DEMO_RACE_TEXT,
} from "@/data/mockData";
import { computeMetrics, formatChrono } from "@/lib/typing";
import { cn } from "@/lib/utils";

type RoomView = "waiting" | "running" | "finished";

interface RoomPageProps {
  code: string;
  initialView?: RoomView;
  onNavigate: (path: string) => void;
}

const DOT_CLASS: Record<CursorColor, string> = {
  amber: "bg-primary",
  teal: "bg-teal",
  coral: "bg-coral",
};

const BAR_FILL: Record<CursorColor, string> = {
  amber: "#e5a93c",
  teal: "#2dd4bf",
  coral: "#f07167",
};

export function RoomPage({ code, initialView = "running", onNavigate }: RoomPageProps) {
  const normalizedCode = code.toUpperCase();
  const [view, setView] = useState<RoomView>(initialView);
  const [copied, setCopied] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [typed, setTyped] = useState<string>(
    initialView === "running" ? DEMO_LOCAL_INITIAL_TYPED : "",
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(
    initialView === "running" ? 18 : 0,
  );
  const [startedAt, setStartedAt] = useState<number | null>(null);

  useEffect(() => {
    if (countdown === null) {
      return;
    }
    if (countdown === 0) {
      setCountdown(null);
      setView("running");
      setTyped("");
      setElapsedSeconds(0);
      setStartedAt(Date.now());
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((prev) => (prev === null ? null : prev - 1));
    }, 800);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (view !== "running" || startedAt === null) {
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((Date.now() - startedAt) / 1000);
    }, 100);
    return () => window.clearInterval(timer);
  }, [view, startedAt]);

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(normalizedCode);
    } catch {
      // Presse-papiers indisponible hors contexte sécurisé.
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  function handleStartRace() {
    setCountdown(3);
  }

  function handleRestartRound() {
    setTyped("");
    setElapsedSeconds(0);
    setStartedAt(null);
    setView("waiting");
  }

  function handleTypingChange(nextTyped: string) {
    if (startedAt === null && nextTyped.length > DEMO_LOCAL_INITIAL_TYPED.length) {
      setStartedAt(Date.now() - elapsedSeconds * 1000);
    }
    setTyped(nextTyped);
    if (nextTyped.length >= DEMO_RACE_TEXT.length) {
      setView("finished");
    }
  }

  const localMetrics = computeMetrics(
    DEMO_RACE_TEXT,
    typed,
    Math.max(1, elapsedSeconds),
  );

  const liveRacers = DEMO_RACERS.map((racer) =>
    racer.isLocal
      ? {
          ...racer,
          cursor: typed.length,
          wpm: typed.length > 0 ? localMetrics.wpm : 0,
          accuracy: localMetrics.accuracy,
        }
      : racer,
  );

  const opponents = liveRacers
    .filter((racer) => !racer.isLocal)
    .map((racer) => ({
      id: racer.id,
      pseudo: racer.pseudo,
      position: racer.cursor,
      color: racer.color,
    }));

  return (
    <motion.section
      className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-10 sm:py-12"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-medium tracking-[-0.02em] text-foreground sm:text-3xl">
            Salon <span className="font-mono text-primary">{normalizedCode}</span>
          </h1>
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyCode}
            aria-label={`Copier le code du salon ${normalizedCode}`}
          >
            {copied ? (
              <Check className="h-4 w-4 text-primary" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4 text-secondary" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>{copied ? "Code copié" : "Copier le code"}</span>
          </Button>
          <span className="sr-only" aria-live="polite">
            {copied ? `Code ${normalizedCode} copié dans le presse-papiers` : ""}
          </span>
        </div>

        <div
          role="group"
          aria-label="État du salon"
          className="inline-flex w-fit items-center rounded-lg border border-[color:var(--color-border)] bg-surface p-1"
        >
          {(
            [
              { key: "waiting", label: "Attente" },
              { key: "running", label: "Course" },
              { key: "finished", label: "Podium" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={view === item.key}
              onClick={() => {
                setCountdown(null);
                setView(item.key);
                if (item.key === "running" && typed.length === 0) {
                  setTyped(DEMO_LOCAL_INITIAL_TYPED);
                  setElapsedSeconds(18);
                }
              }}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer",
                view === item.key
                  ? "bg-surface-raised text-foreground"
                  : "text-secondary hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {view === "waiting" && (
        <div className="grid grid-cols-1 gap-10 border-t border-[color:var(--color-border)] pt-8 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium text-foreground">Joueurs prêts</h2>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-secondary">
                <Users className="h-4 w-4 text-muted" strokeWidth={1.5} aria-hidden="true" />
                <span>{DEMO_RACERS.length} / 8</span>
              </span>
            </div>

            <ul className="divide-y divide-[color:var(--color-border)] border-y border-[color:var(--color-border)]">
              {DEMO_RACERS.map((racer) => (
                <li key={racer.id} className="flex h-12 items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn("h-2.5 w-2.5 rounded-full", DOT_CLASS[racer.color])}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-medium text-foreground">
                      {racer.pseudo}
                      {racer.isLocal ? " (vous)" : ""}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-secondary">
                    {racer.isHost ? "Hôte" : "Prêt"}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col justify-between gap-6 rounded-xl border border-[color:var(--color-border)] bg-surface p-6">
            <div className="space-y-2">
              <h2 className="text-base font-medium text-foreground">Départ synchronisé</h2>
              <p className="text-sm leading-relaxed text-secondary">
                Tous les participants reçoivent le même texte français et partent ensemble après un
                compte à rebours de trois secondes.
              </p>
            </div>

            <div aria-live="polite" className="flex items-center justify-between gap-4">
              {countdown !== null ? (
                <p className="font-mono text-3xl font-medium tabular-nums text-primary">
                  Départ dans {countdown}
                </p>
              ) : (
                <Button onClick={handleStartRace}>
                  <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Lancer la course</span>
                </Button>
              )}

              <Button variant="ghost" size="sm" onClick={() => onNavigate("/multi")}>
                Quitter
              </Button>
            </div>
          </div>
        </div>
      )}

      {view === "running" && (
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-sm font-medium text-secondary">Progression en direct</h2>
              <p className="font-mono text-xs tabular-nums text-secondary">
                Temps {formatChrono(elapsedSeconds)} · {localMetrics.wpm} WPM ·{" "}
                {localMetrics.accuracy}&#160;%
              </p>
            </div>

            <ul className="flex flex-col gap-2.5">
              {liveRacers.map((racer) => {
                const percent = Math.min(
                  100,
                  Math.round((racer.cursor / DEMO_RACE_TEXT.length) * 100),
                );
                return (
                  <li
                    key={racer.id}
                    className="grid grid-cols-[120px_1fr_112px] items-center gap-4 text-sm sm:grid-cols-[150px_1fr_128px]"
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <span
                        className={cn("h-2 w-2 shrink-0 rounded-full", DOT_CLASS[racer.color])}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium text-foreground">
                        {racer.pseudo}
                        {racer.isLocal ? " (vous)" : ""}
                      </span>
                    </span>

                    <svg
                      viewBox="0 0 100 4"
                      preserveAspectRatio="none"
                      className="h-1.5 w-full overflow-hidden rounded-full bg-surface"
                      aria-hidden="true"
                    >
                      <rect x="0" y="0" width={percent} height="4" fill={BAR_FILL[racer.color]} />
                    </svg>

                    <span className="whitespace-nowrap text-right font-mono text-xs tabular-nums text-secondary">
                      <span className={racer.isLocal ? "text-primary" : "text-foreground"}>
                        {racer.wpm} WPM
                      </span>{" "}
                      · {percent}&#160;%
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <TypingStage
            text={DEMO_RACE_TEXT}
            typed={typed}
            onChange={handleTypingChange}
            opponents={opponents}
            label={`Zone de frappe du salon ${normalizedCode}`}
          />

          <div className="flex flex-col gap-3 text-xs text-secondary sm:flex-row sm:items-center sm:justify-between">
            <span>Les curseurs colorés indiquent la position exacte de chaque adversaire</span>
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0 whitespace-nowrap"
              onClick={() => onNavigate("/multi")}
            >
              Quitter le salon
            </Button>
          </div>
        </div>
      )}

      {view === "finished" && (
        <div className="flex flex-col gap-6 border-t border-[color:var(--color-border)] pt-8">
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-medium text-foreground">Podium de la manche</h2>
            <p className="text-sm text-secondary">
              Classement final enregistré pour le salon {normalizedCode}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[color:var(--color-border)] text-xs font-normal text-secondary">
                  <th scope="col" className="py-3 pr-4 font-medium">
                    Rang
                  </th>
                  <th scope="col" className="py-3 pr-4 font-medium">
                    Joueur
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right font-medium">
                    WPM
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right font-medium">
                    Précision
                  </th>
                  <th scope="col" className="py-3 text-right font-medium">
                    Temps
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color:var(--color-border)]">
                {DEMO_PODIUM.map((racer, index) => (
                  <tr key={racer.id} className="h-12">
                    <td
                      className={cn(
                        "py-3 pr-4 font-mono tabular-nums",
                        index === 0 ? "font-medium text-primary" : "text-secondary",
                      )}
                    >
                      {index + 1}
                    </td>
                    <td className="py-3 pr-4 font-medium text-foreground">
                      <span className="inline-flex items-center gap-2.5">
                        <span
                          className={cn("h-2 w-2 rounded-full", DOT_CLASS[racer.color])}
                          aria-hidden="true"
                        />
                        <span>
                          {racer.pseudo}
                          {racer.isLocal ? " (vous)" : ""}
                        </span>
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-foreground">
                      {racer.wpm}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-secondary">
                      {racer.accuracy} %
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-secondary">
                      {racer.finishedSeconds !== null ? `${racer.finishedSeconds.toFixed(1)} s` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button onClick={handleRestartRound}>
              <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Nouvelle manche</span>
            </Button>
            <Button variant="outline" onClick={() => onNavigate("/multi")}>
              Retour aux salons
            </Button>
          </div>
        </div>
      )}
    </motion.section>
  );
}

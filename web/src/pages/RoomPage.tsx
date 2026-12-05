import { Check, Copy, Play, RotateCcw, Users } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { TypingStage } from "@/components/TypingStage";
import { Button } from "@/components/ui/button";
import {
  type CursorColor,
  DEMO_LOCAL_INITIAL_TYPED,
  DEMO_PODIUM,
  DEMO_RACERS,
  DEMO_RACE_TEXT,
  DEMO_ROOM_CODE,
} from "@/data/mockData";
import {
  type ApiPodiumEntry,
  type ApiRoom,
  buildRoomWsUrl,
  fetchRoom,
  finishRoom,
  joinRoom,
  restartRoom,
  type RoomSession,
  startRoom,
} from "@/lib/api";
import { computeMetrics, formatChrono, readStoredPseudo } from "@/lib/typing";
import { cn } from "@/lib/utils";

type RoomView = "waiting" | "running" | "finished";

interface RoomPageProps {
  code: string;
  session?: RoomSession | null;
  onSessionChange?: (session: RoomSession) => void;
  initialView?: RoomView;
  onNavigate: (path: string) => void;
}

interface WsEvent {
  type: string;
  room?: ApiRoom;
  seconds?: number;
  pseudo?: string;
  cursor?: number;
  wpm?: number;
  accuracy?: number;
  podium?: ApiPodiumEntry[];
  detail?: string;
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

function buildDemoRoom(view: RoomView): ApiRoom {
  return {
    code: DEMO_ROOM_CODE,
    status: view,
    text: DEMO_RACE_TEXT,
    round_number: 1,
    participants: DEMO_RACERS.map((racer) => ({
      pseudo: racer.pseudo,
      is_host: racer.isHost,
      color: racer.color,
      cursor: racer.cursor,
      wpm: racer.wpm,
      accuracy: racer.accuracy,
      finished_seconds: racer.finishedSeconds,
    })),
    podium:
      view === "finished"
        ? DEMO_PODIUM.map((racer, idx) => ({
            rank: idx + 1,
            pseudo: racer.pseudo,
            color: racer.color,
            wpm: racer.wpm,
            accuracy: racer.accuracy,
            finished_seconds: racer.finishedSeconds ?? 35.0,
          }))
        : [],
  };
}

export function RoomPage({
  code,
  session = null,
  onSessionChange,
  initialView = "running",
  onNavigate,
}: RoomPageProps) {
  const normalizedCode = code.toUpperCase();
  const isDemoRoute = normalizedCode === DEMO_ROOM_CODE && session === null;

  const [room, setRoom] = useState<ApiRoom | null>(() => {
    if (session?.initialRoom) {
      return session.initialRoom;
    }
    return isDemoRoute ? buildDemoRoom(initialView) : null;
  });
  const [isDemoMode, setIsDemoMode] = useState<boolean>(isDemoRoute);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [joinPseudo, setJoinPseudo] = useState<string>(() => readStoredPseudo());
  const [typed, setTyped] = useState<string>(
    isDemoRoute && initialView === "running" ? DEMO_LOCAL_INITIAL_TYPED : "",
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(
    isDemoRoute && initialView === "running" ? 18 : 0,
  );
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [submittedFinish, setSubmittedFinish] = useState<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let active = true;
    fetchRoom(normalizedCode)
      .then((fetched) => {
        if (active) {
          setRoom(fetched);
          setIsDemoMode(false);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }
        if (normalizedCode === DEMO_ROOM_CODE && session === null) {
          setIsDemoMode(true);
          setRoom((prev) => prev ?? buildDemoRoom(initialView));
        } else if (!session?.initialRoom) {
          setError(err instanceof Error ? err.message : "Salon introuvable");
        }
      });
    return () => {
      active = false;
    };
  }, [normalizedCode, session, initialView]);

  useEffect(() => {
    if (isDemoMode || session === null || typeof WebSocket === "undefined") {
      return;
    }
    const ws = new WebSocket(buildRoomWsUrl(normalizedCode, session.token));
    wsRef.current = ws;

    ws.onmessage = (event: MessageEvent<string>) => {
      try {
        const msg = JSON.parse(event.data) as WsEvent;
        if (msg.type === "countdown" && typeof msg.seconds === "number") {
          setCountdown(msg.seconds);
        } else if (msg.type === "room_state" && msg.room) {
          const nextRoom = msg.room;
          setRoom((prev) => {
            if (prev?.status !== "running" && nextRoom.status === "running") {
              setCountdown(null);
              setTyped("");
              setElapsedSeconds(0);
              setSubmittedFinish(false);
              setStartedAt(performance.now());
            } else if (nextRoom.status === "waiting") {
              setCountdown(null);
              setTyped("");
              setElapsedSeconds(0);
              setStartedAt(null);
              setSubmittedFinish(false);
            }
            return nextRoom;
          });
        } else if (
          msg.type === "cursor" &&
          typeof msg.pseudo === "string" &&
          typeof msg.cursor === "number"
        ) {
          const targetPseudo = msg.pseudo;
          const nextCursor = msg.cursor;
          const nextWpm = typeof msg.wpm === "number" ? msg.wpm : 0;
          const nextAccuracy = typeof msg.accuracy === "number" ? msg.accuracy : 100;
          setRoom((prev) => {
            if (!prev) {
              return prev;
            }
            return {
              ...prev,
              participants: prev.participants.map((p) =>
                p.pseudo === targetPseudo
                  ? { ...p, cursor: nextCursor, wpm: nextWpm, accuracy: nextAccuracy }
                  : p,
              ),
            };
          });
        } else if (msg.type === "finished" && msg.room) {
          setCountdown(null);
          setRoom({
            ...msg.room,
            status: "finished",
            podium: msg.podium ?? msg.room.podium,
          });
        } else if (msg.type === "error" && typeof msg.detail === "string") {
          setError(msg.detail);
        }
      } catch {
        // Ignorer une trame serveur illisible.
      }
    };

    return () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      ws.close();
    };
  }, [isDemoMode, normalizedCode, session]);

  useEffect(() => {
    if (!isDemoMode || countdown === null) {
      return;
    }
    if (countdown === 0) {
      setCountdown(null);
      setRoom(buildDemoRoom("running"));
      setTyped("");
      setElapsedSeconds(0);
      setStartedAt(performance.now());
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((prev) => (prev === null ? null : prev - 1));
    }, 800);
    return () => window.clearTimeout(timer);
  }, [isDemoMode, countdown]);

  useEffect(() => {
    if (room?.status !== "running" || startedAt === null) {
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((performance.now() - startedAt) / 1000);
    }, 100);
    return () => window.clearInterval(timer);
  }, [room?.status, startedAt]);

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(normalizedCode);
    } catch {
      // Presse-papiers indisponible hors contexte sécurisé.
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function handleJoinInline(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = joinPseudo.trim();
    if (!cleaned) {
      setError("Saisissez un pseudo pour rejoindre le salon");
      return;
    }
    setError(null);
    try {
      const joined = await joinRoom(normalizedCode, cleaned);
      setRoom(joined.room);
      onSessionChange?.({
        code: joined.code,
        token: joined.player_token,
        pseudo: cleaned,
        isHost: false,
        initialRoom: joined.room,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de rejoindre ce salon");
    }
  }

  async function handleStartRace() {
    if (isDemoMode) {
      setCountdown(3);
      return;
    }
    if (!session) {
      return;
    }
    setError(null);
    try {
      const updated = await startRoom(normalizedCode, session.token);
      setRoom(updated);
      setCountdown(null);
      setTyped("");
      setElapsedSeconds(0);
      setSubmittedFinish(false);
      setStartedAt(performance.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de lancer la course");
    }
  }

  async function handleRestartRound() {
    if (isDemoMode) {
      setTyped("");
      setElapsedSeconds(0);
      setStartedAt(null);
      setRoom(buildDemoRoom("waiting"));
      return;
    }
    if (!session) {
      return;
    }
    setError(null);
    try {
      const updated = await restartRoom(normalizedCode, session.token);
      setRoom(updated);
      setTyped("");
      setElapsedSeconds(0);
      setStartedAt(null);
      setSubmittedFinish(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'ouvrir une nouvelle manche");
    }
  }

  function handleTypingChange(nextTyped: string) {
    if (!room || room.status !== "running") {
      return;
    }
    let effectiveStart = startedAt;
    if (effectiveStart === null) {
      effectiveStart = performance.now() - elapsedSeconds * 1000;
      setStartedAt(effectiveStart);
    }
    setTyped(nextTyped);

    const nowSeconds = Math.max(0.25, (performance.now() - effectiveStart) / 1000);
    const liveMetrics = computeMetrics(room.text, nextTyped, nowSeconds);
    const boundedWpm = Math.min(300, liveMetrics.wpm);
    const ws = wsRef.current;

    if (!isDemoMode && ws !== null && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: "cursor",
          cursor: nextTyped.length,
          wpm: boundedWpm,
          accuracy: liveMetrics.accuracy,
        }),
      );
    }

    if (nextTyped.length >= room.text.length) {
      if (isDemoMode) {
        setRoom(buildDemoRoom("finished"));
        return;
      }
      if (session && !submittedFinish) {
        setSubmittedFinish(true);
        const payload = {
          wpm: boundedWpm,
          accuracy: liveMetrics.accuracy,
          elapsed_seconds: Number(nowSeconds.toFixed(2)),
        };
        if (ws !== null && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "finish", ...payload }));
        } else {
          finishRoom(normalizedCode, session.token, payload)
            .then((updated) => setRoom(updated))
            .catch((err: unknown) => {
              setSubmittedFinish(false);
              setError(
                err instanceof Error ? err.message : "Impossible d'enregistrer votre résultat",
              );
            });
        }
      }
    }
  }

  const localPseudo = session?.pseudo ?? (isDemoMode ? "Camille" : null);
  const canHostActions = isDemoMode || Boolean(session?.isHost);
  const activeText = room?.text ?? "";
  const localMetrics = computeMetrics(activeText, typed, Math.max(1, elapsedSeconds));

  const participants = (room?.participants ?? []).map((participant) => {
    const isLocal =
      localPseudo !== null && participant.pseudo.toLowerCase() === localPseudo.toLowerCase();
    if (isLocal && room?.status === "running") {
      return {
        ...participant,
        isLocal: true,
        cursor: typed.length,
        wpm: typed.length > 0 ? localMetrics.wpm : 0,
        accuracy: localMetrics.accuracy,
      };
    }
    return { ...participant, isLocal };
  });

  const opponents = participants
    .filter((participant) => !participant.isLocal)
    .map((participant) => ({
      id: participant.pseudo,
      pseudo: participant.pseudo,
      position: participant.cursor,
      color: participant.color,
    }));

  const currentStatus: RoomView =
    room?.status === "waiting" || room?.status === "countdown"
      ? "waiting"
      : room?.status === "finished"
        ? "finished"
        : "running";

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
            onClick={() => void handleCopyCode()}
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

        {isDemoMode && (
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
                aria-pressed={currentStatus === item.key}
                onClick={() => {
                  setCountdown(null);
                  setRoom(buildDemoRoom(item.key));
                  if (item.key === "running" && typed.length === 0) {
                    setTyped(DEMO_LOCAL_INITIAL_TYPED);
                    setElapsedSeconds(18);
                  }
                }}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer",
                  currentStatus === item.key
                    ? "bg-surface-raised text-foreground"
                    : "text-secondary hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {error !== null && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}

      {!room && error === null && <p className="text-sm text-secondary">Chargement du salon…</p>}

      {room !== null && !isDemoMode && session === null && room.status === "waiting" && (
        <form
          onSubmit={(event) => void handleJoinInline(event)}
          className="flex flex-col gap-3 rounded-xl border border-[color:var(--color-border)] bg-surface p-6 sm:flex-row sm:items-end"
        >
          <div className="flex flex-col gap-2">
            <label htmlFor="room-join-pseudo" className="text-sm text-secondary">
              Choisissez un pseudo pour entrer dans ce salon
            </label>
            <input
              id="room-join-pseudo"
              type="text"
              value={joinPseudo}
              maxLength={20}
              onChange={(event) => setJoinPseudo(event.target.value)}
              className="h-10 w-56 rounded-lg border border-[color:var(--color-border-strong)] bg-background px-3.5 text-sm text-foreground focus:border-primary"
            />
          </div>
          <Button type="submit">Rejoindre le salon</Button>
        </form>
      )}

      {room !== null && currentStatus === "waiting" && (
        <div className="grid grid-cols-1 gap-10 border-t border-[color:var(--color-border)] pt-8 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium text-foreground">Joueurs prêts</h2>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-secondary">
                <Users className="h-4 w-4 text-muted" strokeWidth={1.5} aria-hidden="true" />
                <span>{participants.length} / 8</span>
              </span>
            </div>

            <ul className="divide-y divide-[color:var(--color-border)] border-y border-[color:var(--color-border)]">
              {participants.map((racer) => (
                <li key={racer.pseudo} className="flex h-12 items-center justify-between">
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
                    {racer.is_host ? "Hôte" : "Prêt"}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col justify-between gap-6 rounded-xl border border-[color:var(--color-border)] bg-surface p-6">
            <div className="space-y-2">
              <h2 className="text-base font-medium text-foreground">Départ synchronisé</h2>
              <p className="text-sm leading-relaxed text-secondary">
                Tous les participants reçoivent le même texte français et partent ensemble au signal
                de l'hôte.
              </p>
            </div>

            <div aria-live="polite" className="flex items-center justify-between gap-4">
              {countdown !== null ? (
                <p className="font-mono text-3xl font-medium tabular-nums text-primary">
                  Départ dans {countdown}
                </p>
              ) : canHostActions ? (
                <Button onClick={() => void handleStartRace()}>
                  <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Lancer la course</span>
                </Button>
              ) : (
                <p className="text-sm text-secondary">En attente du lancement par l'hôte</p>
              )}

              <Button variant="ghost" size="sm" onClick={() => onNavigate("/multi")}>
                Quitter
              </Button>
            </div>
          </div>
        </div>
      )}

      {room !== null && currentStatus === "running" && (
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
              {participants.map((racer) => {
                const percent =
                  activeText.length > 0
                    ? Math.min(100, Math.round((racer.cursor / activeText.length) * 100))
                    : 0;
                return (
                  <li
                    key={racer.pseudo}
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
            text={activeText}
            typed={typed}
            onChange={handleTypingChange}
            opponents={opponents}
            disabled={submittedFinish}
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

      {room !== null && currentStatus === "finished" && (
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
                {room.podium.map((entry) => {
                  const isLocal =
                    localPseudo !== null &&
                    entry.pseudo.toLowerCase() === localPseudo.toLowerCase();
                  return (
                    <tr key={entry.pseudo} className="h-12">
                      <td
                        className={cn(
                          "py-3 pr-4 font-mono tabular-nums",
                          entry.rank === 1 ? "font-medium text-primary" : "text-secondary",
                        )}
                      >
                        {entry.rank}
                      </td>
                      <td className="py-3 pr-4 font-medium text-foreground">
                        <span className="inline-flex items-center gap-2.5">
                          <span
                            className={cn("h-2 w-2 rounded-full", DOT_CLASS[entry.color])}
                            aria-hidden="true"
                          />
                          <span>
                            {entry.pseudo}
                            {isLocal ? " (vous)" : ""}
                          </span>
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums text-foreground">
                        {entry.wpm}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums text-secondary">
                        {entry.accuracy}&#160;%
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-secondary">
                        {entry.finished_seconds.toFixed(1)} s
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {canHostActions && (
              <Button onClick={() => void handleRestartRound()}>
                <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Nouvelle manche</span>
              </Button>
            )}
            <Button variant="outline" onClick={() => onNavigate("/multi")}>
              Retour aux salons
            </Button>
          </div>
        </div>
      )}
    </motion.section>
  );
}

import { ArrowRight, Plus, User, Users } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { DEMO_ROOM_CODE } from "@/data/mockData";
import { createRoom, joinRoom, type RoomSession } from "@/lib/api";
import { readStoredPseudo, writeStoredPseudo } from "@/lib/typing";

interface MultiPageProps {
  onNavigate: (path: string) => void;
  onRoomJoined?: (session: RoomSession) => void;
}

export function MultiPage({ onNavigate, onRoomJoined }: MultiPageProps) {
  const [pseudo, setPseudo] = useState<string>(() => readStoredPseudo());
  const [roomCode, setRoomCode] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  function handlePseudoChange(next: string) {
    setPseudo(next);
    writeStoredPseudo(next);
    if (error) {
      setError(null);
    }
  }

  async function handleCreateRoom() {
    const cleanPseudo = pseudo.trim();
    if (!cleanPseudo) {
      setError("Saisissez un pseudo avant de créer un salon");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createRoom(cleanPseudo);
      onRoomJoined?.({
        code: created.code,
        token: created.player_token,
        pseudo: cleanPseudo,
        isHost: true,
        initialRoom: created.room,
      });
      onNavigate(`/salon/${created.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de créer le salon");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanPseudo = pseudo.trim();
    const cleanedCode = roomCode.trim().toUpperCase();
    if (!cleanPseudo) {
      setError("Saisissez un pseudo avant de rejoindre un salon");
      return;
    }
    if (!/^[A-Z0-9]{6}$/.test(cleanedCode)) {
      setError("Entrez un code de salon à 6 caractères (exemple : DEMO01)");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const joined = await joinRoom(cleanedCode, cleanPseudo);
      const isHost = joined.room.participants.some(
        (p) => p.pseudo.toLowerCase() === cleanPseudo.toLowerCase() && p.is_host,
      );
      onRoomJoined?.({
        code: joined.code,
        token: joined.player_token,
        pseudo: cleanPseudo,
        isHost,
        initialRoom: joined.room,
      });
      onNavigate(`/salon/${joined.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de rejoindre ce salon");
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.section
      className="mx-auto grid w-full max-w-5xl grid-cols-1 items-start gap-12 px-6 py-10 sm:py-12 lg:grid-cols-[1.15fr_0.85fr]"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex flex-col gap-8">
        <div className="space-y-2">
          <h1 className="text-2xl font-medium tracking-[-0.02em] text-foreground sm:text-3xl">
            Courses multijoueur
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-secondary">
            Créez un salon privé ou entrez un code à six caractères pour affronter jusqu'à sept
            adversaires en direct sur le même texte français.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="multi-pseudo" className="flex items-center gap-2 text-sm text-secondary">
            <User className="h-4 w-4 text-muted" strokeWidth={1.5} aria-hidden="true" />
            <span>Votre pseudo</span>
          </label>
          <input
            id="multi-pseudo"
            type="text"
            value={pseudo}
            maxLength={20}
            onChange={(event) => handlePseudoChange(event.target.value)}
            placeholder="Camille"
            aria-invalid={error !== null && !pseudo.trim()}
            className="h-10 max-w-xs rounded-lg border border-[color:var(--color-border-strong)] bg-surface px-3.5 text-sm text-foreground placeholder:text-muted transition-colors duration-150 focus:border-primary"
          />
        </div>

        {error !== null && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-8 border-t border-[color:var(--color-border)] pt-8">
          <div className="flex flex-col gap-3">
            <h2 className="text-base font-medium text-foreground">Créer un salon</h2>
            <p className="text-sm text-secondary">
              Vous recevez un code court à partager et vous déclenchez le compte à rebours quand
              tout le monde est prêt.
            </p>
            <div className="pt-1">
              <Button disabled={busy} onClick={() => void handleCreateRoom()}>
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Créer un salon</span>
              </Button>
            </div>
          </div>

          <form
            onSubmit={(event) => void handleJoinSubmit(event)}
            className="flex flex-col gap-3 border-t border-[color:var(--color-border)] pt-8"
            noValidate
          >
            <h2 className="text-base font-medium text-foreground">Rejoindre par code</h2>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex flex-col gap-2">
                <label htmlFor="room-code" className="text-sm text-secondary">
                  Code du salon
                </label>
                <input
                  id="room-code"
                  type="text"
                  value={roomCode}
                  maxLength={6}
                  onChange={(event) => {
                    setRoomCode(event.target.value.toUpperCase());
                    if (error) {
                      setError(null);
                    }
                  }}
                  placeholder="DEMO01"
                  aria-invalid={error !== null && roomCode.trim().length > 0}
                  className="h-10 w-44 rounded-lg border border-[color:var(--color-border-strong)] bg-surface px-3.5 font-mono text-sm uppercase tracking-[0.16em] text-foreground placeholder:text-muted transition-colors duration-150 focus:border-primary"
                />
              </div>
              <Button type="submit" variant="secondary" disabled={busy}>
                <span>Rejoindre</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </Button>
            </div>
          </form>
        </div>
      </div>

      <aside
        aria-label="Aperçu d'une course multijoueur"
        className="flex flex-col gap-6 rounded-xl border border-[color:var(--color-border)] bg-surface p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-foreground">Course en direct</h2>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-secondary">
            <Users className="h-3.5 w-3.5 text-muted" strokeWidth={1.5} aria-hidden="true" />
            <span>3 / 8 joueurs</span>
          </span>
        </div>

        <div className="rounded-lg border border-[color:var(--color-border)] bg-background px-4 pb-4 pt-8 font-mono text-sm leading-[2.5] text-target">
          <span className="text-foreground">Sur le clavier mécanique, chaque </span>
          <span className="relative inline-block w-0 align-baseline">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-3.5 left-0 h-4 w-[2px] rounded-full bg-coral"
            >
              <span className="absolute -top-5 left-0 whitespace-nowrap rounded-[3px] bg-coral px-1.5 py-0.5 font-sans text-[11px] font-medium leading-none text-background">
                Théo
              </span>
            </span>
          </span>
          <span className="text-foreground">touche répond </span>
          <span className="relative inline-block w-0 align-baseline">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-3.5 left-0 h-4 w-[2px] rounded-full bg-teal"
            >
              <span className="absolute -top-5 left-0 whitespace-nowrap rounded-[3px] bg-teal px-1.5 py-0.5 font-sans text-[11px] font-medium leading-none text-background">
                Léna
              </span>
            </span>
          </span>
          <span className="text-target">sans délai pendant la course</span>
        </div>

        <ul className="space-y-2.5 text-xs">
          <li className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-foreground">
              <span className="h-2 w-2 rounded-full bg-teal" aria-hidden="true" />
              <span>Léna</span>
            </span>
            <span className="font-mono tabular-nums text-secondary">76 WPM · 58 %</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-foreground">
              <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
              <span>Camille</span>
            </span>
            <span className="font-mono tabular-nums text-secondary">64 WPM · 42 %</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-foreground">
              <span className="h-2 w-2 rounded-full bg-coral" aria-hidden="true" />
              <span>Théo</span>
            </span>
            <span className="font-mono tabular-nums text-secondary">58 WPM · 31 %</span>
          </li>
        </ul>

        <div className="border-t border-[color:var(--color-border)] pt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onNavigate(`/salon/${DEMO_ROOM_CODE}`)}
          >
            <span>Ouvrir le salon {DEMO_ROOM_CODE}</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </Button>
        </div>
      </aside>
    </motion.section>
  );
}

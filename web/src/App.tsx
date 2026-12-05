import { MotionConfig } from "motion/react";
import { useEffect, useState } from "react";

import type { RoomSession } from "@/lib/api";
import { cn } from "@/lib/utils";
import { MultiPage } from "@/pages/MultiPage";
import { RoomPage } from "@/pages/RoomPage";
import { SoloPage } from "@/pages/SoloPage";

interface AppProps {
  initialPath?: string;
}

function parseRoute(fullPath: string): {
  pathname: string;
  search: string;
} {
  const [pathname, query = ""] = fullPath.split("?");
  return { pathname: pathname || "/", search: query ? `?${query}` : "" };
}

export function App({ initialPath }: AppProps) {
  const [locationPath, setLocationPath] = useState<string>(
    () => initialPath ?? `${window.location.pathname}${window.location.search}`,
  );
  // Les jetons de participants vivent uniquement en mémoire React (jamais dans localStorage/sessionStorage).
  const [roomSessions, setRoomSessions] = useState<Record<string, RoomSession>>({});

  useEffect(() => {
    if (initialPath !== undefined) {
      return;
    }
    function handlePopState() {
      setLocationPath(`${window.location.pathname}${window.location.search}`);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [initialPath]);

  function navigate(nextPath: string) {
    if (initialPath === undefined) {
      window.history.pushState({}, "", nextPath);
    }
    setLocationPath(nextPath);
  }

  function saveRoomSession(session: RoomSession) {
    setRoomSessions((prev) => ({
      ...prev,
      [session.code.toUpperCase()]: session,
    }));
  }

  const { pathname, search } = parseRoute(locationPath);
  const roomMatch = /^\/salon\/([a-zA-Z0-9]+)\/?$/.exec(pathname);
  const isMulti = pathname === "/multi" || roomMatch !== null;
  const searchParams = new URLSearchParams(search);
  const initialRoomView = searchParams.get("etat") === "attente" ? "waiting" : "running";
  const roomCode = roomMatch ? roomMatch[1].toUpperCase() : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-svh flex-col bg-background text-foreground">
        <a
          href="#contenu-principal"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
        >
          Aller au contenu principal
        </a>

        <header className="border-b border-[color:var(--color-border)]">
          <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-6">
            <a
              href="/"
              onClick={(event) => {
                event.preventDefault();
                navigate("/");
              }}
              className="inline-flex items-center gap-2 font-mono text-base font-medium tracking-[-0.02em] text-foreground transition-colors duration-150 hover:text-primary"
            >
              <span className="h-4 w-0.5 rounded-full bg-primary" aria-hidden="true" />
              <span>frappe</span>
            </a>

            <nav aria-label="Navigation principale" className="flex items-center gap-6">
              <a
                href="/"
                aria-current={!isMulti ? "page" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  navigate("/");
                }}
                className={cn(
                  "relative py-2 text-sm font-medium transition-colors duration-150",
                  !isMulti ? "text-foreground" : "text-secondary hover:text-foreground",
                )}
              >
                Parcours
                {!isMulti && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-primary"
                  />
                )}
              </a>
              <a
                href="/multi"
                aria-current={isMulti ? "page" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  navigate("/multi");
                }}
                className={cn(
                  "relative py-2 text-sm font-medium transition-colors duration-150",
                  isMulti ? "text-foreground" : "text-secondary hover:text-foreground",
                )}
              >
                Multijoueur
                {isMulti && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-primary"
                  />
                )}
              </a>
            </nav>
          </div>
        </header>

        <main id="contenu-principal" className="flex-1">
          {roomCode !== null ? (
            <RoomPage
              key={`${roomCode}-${initialRoomView}`}
              code={roomCode}
              session={roomSessions[roomCode] ?? null}
              onSessionChange={saveRoomSession}
              initialView={initialRoomView}
              onNavigate={navigate}
            />
          ) : pathname === "/multi" ? (
            <MultiPage onNavigate={navigate} onRoomJoined={saveRoomSession} />
          ) : (
            <SoloPage />
          )}
        </main>
      </div>
    </MotionConfig>
  );
}

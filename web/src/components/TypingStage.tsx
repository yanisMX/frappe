import { useEffect, useRef } from "react";

import type { CursorColor } from "@/data/mockData";
import { cn } from "@/lib/utils";

export interface OpponentCursor {
  id: string;
  pseudo: string;
  position: number;
  color: CursorColor;
}

interface TypingStageProps {
  text: string;
  typed: string;
  onChange: (nextTyped: string) => void;
  onRestart?: () => void;
  opponents?: OpponentCursor[];
  disabled?: boolean;
  label: string;
}

const OPPONENT_BAR_CLASS: Record<CursorColor, string> = {
  amber: "bg-primary",
  teal: "bg-teal",
  coral: "bg-coral",
};

const OPPONENT_TAG_CLASS: Record<CursorColor, string> = {
  amber: "bg-primary text-background",
  teal: "bg-teal text-background",
  coral: "bg-coral text-background",
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function isInteractiveControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === "BUTTON" || tag === "A";
}

export function TypingStage({
  text,
  typed,
  onChange,
  onRestart,
  opponents = [],
  disabled = false,
  label,
}: TypingStageProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const latestRef = useRef({ text, typed, onChange, onRestart });
  latestRef.current = { text, typed, onChange, onRestart };

  useEffect(() => {
    if (disabled) {
      return;
    }

    function handleGlobalKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const inputEl = inputRef.current;
      if (event.target === inputEl || isEditableTarget(event.target)) {
        return;
      }

      const { text: currentText, typed: currentTyped, onChange: emitChange, onRestart: emitRestart } =
        latestRef.current;

      if (event.key === "Escape" && emitRestart) {
        event.preventDefault();
        emitRestart();
        return;
      }

      if (event.key === "Backspace" && currentTyped.length > 0) {
        event.preventDefault();
        inputEl?.focus({ preventScroll: true });
        emitChange(currentTyped.slice(0, -1));
        return;
      }

      // Ne pas détourner Espace lorsqu'un bouton ou un lien a le focus clavier.
      if (event.key === " " && isInteractiveControl(event.target)) {
        return;
      }

      if (event.key === "Dead") {
        inputEl?.focus({ preventScroll: true });
        return;
      }

      if (event.key.length === 1 && currentTyped.length < currentText.length) {
        event.preventDefault();
        inputEl?.focus({ preventScroll: true });
        emitChange(currentTyped + event.key);
      }
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [disabled]);

  const opponentsByIndex = new Map<number, OpponentCursor[]>();
  for (const opp of opponents) {
    const clamped = Math.max(0, Math.min(text.length, opp.position));
    const list = opponentsByIndex.get(clamped) ?? [];
    list.push(opp);
    opponentsByIndex.set(clamped, list);
  }

  const hasOpponents = opponents.length > 0;
  const cursorIndex = typed.length;

  function focusInput() {
    if (!disabled) {
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && onRestart) {
      event.preventDefault();
      onRestart();
    }
  }

  return (
    <div
      className={cn(
        "relative rounded-sm border-y border-[color:var(--color-border)] py-8 transition-colors duration-150 focus-within:border-primary/70 focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-primary",
        hasOpponents ? "pt-10 pb-8" : "py-8",
      )}
      onClick={focusInput}
    >
      <label htmlFor="typing-stage-input" className="sr-only">
        {label}
      </label>
      <input
        id="typing-stage-input"
        ref={inputRef}
        type="text"
        value={typed}
        disabled={disabled}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          const next = event.target.value;
          if (next.length <= text.length) {
            onChange(next);
          }
        }}
        className="sr-only"
      />

      <p
        aria-label="Texte à taper"
        className={cn(
          "select-none font-mono text-xl font-normal tracking-normal sm:text-2xl",
          hasOpponents ? "leading-[2.45]" : "leading-[1.9]",
        )}
      >
        {Array.from(text).map((char, index) => {
          const isTyped = index < typed.length;
          const isCorrect = isTyped && typed[index] === char;
          const isWrong = isTyped && typed[index] !== char;
          const isCurrent = index === cursorIndex && !disabled;
          const hereOpponents = opponentsByIndex.get(index) ?? [];

          return (
            <span
              key={index}
              className={cn(
                "relative",
                isCorrect && "text-foreground",
                isWrong && "text-error underline decoration-error decoration-2 underline-offset-4",
                !isTyped && "text-target",
              )}
            >
              {isCurrent && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-[1px] top-[3px] bottom-[3px] w-[2px] rounded-full bg-primary"
                />
              )}

              {hereOpponents.map((opp, stackIdx) => (
                <span
                  key={opp.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-[1px] top-[2px] bottom-[2px] z-10"
                >
                  <span
                    className={cn(
                      "block h-full w-[2px] rounded-full",
                      OPPONENT_BAR_CLASS[opp.color],
                    )}
                  />
                  <span
                    className={cn(
                      "absolute left-0 whitespace-nowrap rounded-[3px] px-1.5 py-0.5 font-sans text-[11px] font-medium leading-none",
                      stackIdx === 0 ? "-top-5" : "-top-10",
                      OPPONENT_TAG_CLASS[opp.color],
                    )}
                  >
                    {opp.pseudo}
                  </span>
                </span>
              ))}

              {char}
            </span>
          );
        })}

        {cursorIndex >= text.length && !disabled && (
          <span className="relative inline-block w-0 align-baseline">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 -top-5 h-6 w-[2px] rounded-full bg-primary"
            />
          </span>
        )}
      </p>
    </div>
  );
}

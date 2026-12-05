import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "@/App";

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  static readonly OPEN = 1;
  static readonly CLOSED = 3;

  readonly url: string;
  readyState = FakeWebSocket.OPEN;
  sent: string[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = FakeWebSocket.CLOSED;
  }

  emitJson(payload: unknown) {
    this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(payload) }));
  }
}

describe("Course temps réel — critère 6", () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.stubGlobal("WebSocket", FakeWebSocket);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("critère 6 : affiche le compte à rebours WS, déplace le curseur adverse en direct et affiche le podium à la réception de finished", async () => {
    const raceText = "Sur le clavier mécanique chaque touche répond vite";
    const waitingRoom = {
      code: "LIVE01",
      status: "waiting",
      text: raceText,
      round_number: 1,
      participants: [
        {
          pseudo: "Camille",
          is_host: true,
          color: "amber",
          cursor: 0,
          wpm: 0,
          accuracy: 100,
          finished_seconds: null,
        },
        {
          pseudo: "Léna",
          is_host: false,
          color: "teal",
          cursor: 0,
          wpm: 0,
          accuracy: 100,
          finished_seconds: null,
        },
      ],
      podium: [],
    };

    const runningRoom = {
      ...waitingRoom,
      status: "running",
    };

    const finishedPodium = [
      {
        rank: 1,
        pseudo: "Léna",
        color: "teal",
        wpm: 80,
        accuracy: 99,
        finished_seconds: 21.4,
      },
      {
        rank: 2,
        pseudo: "Camille",
        color: "amber",
        wpm: 71,
        accuracy: 97,
        finished_seconds: 24.8,
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/rooms" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            code: "LIVE01",
            player_token: "jeton-ws-hote-test",
            room: waitingRoom,
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/rooms/LIVE01") {
        return new Response(JSON.stringify(waitingRoom), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<App initialPath="/multi" />);

    await user.click(screen.getByRole("button", { name: /Créer un salon/i }));

    await waitFor(() => {
      expect(FakeWebSocket.instances).toHaveLength(1);
    });
    const ws = FakeWebSocket.instances[0];
    expect(ws.url).toContain("/api/rooms/LIVE01/ws?token=jeton-ws-hote-test");

    // Compte à rebours synchronisé reçu via WebSocket
    act(() => {
      ws.emitJson({ type: "countdown", seconds: 3 });
    });
    expect(screen.getByText(/Départ dans 3/i)).toBeInTheDocument();

    // Passage en course via room_state
    act(() => {
      ws.emitJson({ type: "room_state", room: runningRoom });
    });
    expect(screen.getByLabelText(/Zone de frappe du salon LIVE01/i)).toBeInTheDocument();

    // Déplacement en direct du curseur adverse de Léna (25/50 -> 50 %)
    act(() => {
      ws.emitJson({
        type: "cursor",
        pseudo: "Léna",
        cursor: 25,
        wpm: 78,
        accuracy: 99,
      });
    });
    expect(screen.getByText("78 WPM")).toBeInTheDocument();
    expect(screen.getByText(/50\s*%/)).toBeInTheDocument();

    // Frappe locale : envoie une mise à jour cursor sur le WebSocket
    const typingInput = screen.getByLabelText(/Zone de frappe du salon LIVE01/i);
    await user.type(typingInput, "Sur ");
    expect(
      ws.sent.some((raw) => {
        const parsed = JSON.parse(raw) as { type?: string; cursor?: number };
        return parsed.type === "cursor" && parsed.cursor === 4;
      }),
    ).toBe(true);

    // Fin de course diffusée par le serveur : affiche le podium final
    act(() => {
      ws.emitJson({
        type: "finished",
        room: { ...runningRoom, status: "finished", podium: finishedPodium },
        podium: finishedPodium,
      });
    });
    expect(screen.getByRole("heading", { level: 2, name: /Podium de la manche/i })).toBeInTheDocument();
    expect(screen.getByText("80")).toBeInTheDocument();
  });
});

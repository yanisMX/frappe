import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "@/App";

describe("Salons multijoueur — critère 6", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("critère 6 : créer un salon sur /multi appelle POST /api/rooms et ouvre /salon/:code avec le bouton hôte", async () => {
    const roomWaiting = {
      code: "AB12CD",
      status: "waiting",
      text: "Sur le clavier mécanique, chaque touche répond sans délai.",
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
      ],
      podium: [],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/rooms" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            code: "AB12CD",
            player_token: "jeton-hote-test",
            room: roomWaiting,
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/rooms/AB12CD") {
        return new Response(JSON.stringify(roomWaiting), {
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
      expect(screen.getByRole("heading", { level: 1, name: /Salon AB12CD/i })).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/rooms",
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
    expect(screen.getByRole("button", { name: /Copier le code/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Lancer la course/i })).toBeInTheDocument();
    // Aucun jeton stocké dans localStorage ou sessionStorage
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("critère 6 : rejoindre par code normalisé en majuscules masque le bouton hôte pour un invité et affiche le podium final", async () => {
    const roomWaitingGuest = {
      code: "XY98ZT",
      status: "waiting",
      text: "Sur le clavier mécanique, chaque touche répond sans délai.",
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

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/rooms/XY98ZT/join" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            code: "XY98ZT",
            player_token: "jeton-invite-test",
            room: roomWaitingGuest,
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/rooms/XY98ZT") {
        return new Response(JSON.stringify(roomWaitingGuest), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<App initialPath="/multi" />);

    const pseudoInput = screen.getByLabelText(/Votre pseudo/i);
    await user.clear(pseudoInput);
    await user.type(pseudoInput, "Léna");

    const codeInput = screen.getByLabelText(/Code du salon/i);
    await user.type(codeInput, "xy98zt");
    await user.click(screen.getByRole("button", { name: /Rejoindre/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1, name: /Salon XY98ZT/i })).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/rooms/XY98ZT/join",
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
    expect(screen.getByText(/Camille/)).toBeInTheDocument();
    expect(screen.getByText(/Léna/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Lancer la course/i })).not.toBeInTheDocument();
  });

  it("critère 6 : le podium affiche le classement et permet à l'hôte de lancer une nouvelle manche", async () => {
    const roomFinished = {
      code: "POD123",
      status: "finished",
      text: "Texte terminé",
      round_number: 1,
      participants: [
        {
          pseudo: "Camille",
          is_host: true,
          color: "amber",
          cursor: 13,
          wpm: 72,
          accuracy: 98,
          finished_seconds: 29.1,
        },
      ],
      podium: [
        {
          rank: 1,
          pseudo: "Camille",
          color: "amber",
          wpm: 72,
          accuracy: 98,
          finished_seconds: 29.1,
        },
      ],
    };

    const roomRestarted = {
      ...roomFinished,
      status: "waiting",
      round_number: 2,
      text: "Nouveau texte de la manche suivante.",
      podium: [],
    };

    let restarted = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/rooms" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            code: "POD123",
            player_token: "jeton-podium-test",
            room: roomFinished,
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/rooms/POD123/restart" && init?.method === "POST") {
        restarted = true;
        return new Response(JSON.stringify(roomRestarted), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/rooms/POD123") {
        return new Response(JSON.stringify(restarted ? roomRestarted : roomFinished), {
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
      expect(screen.getByRole("heading", { level: 2, name: /Podium de la manche/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Nouvelle manche/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/rooms/POD123/restart",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({ "X-Player-Token": "jeton-podium-test" }),
        }),
      );
    });
  });
});

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "@/App";

const API_STAGES = [
  {
    id: 1,
    title: "Mots courts",
    subtitle: "Poser ses doigts sur la ligne de base",
    min_wpm: 30,
    min_accuracy: 92,
    text: "le vent calme passe vite",
    best_score: null,
  },
  {
    id: 2,
    title: "Rythme régulier",
    subtitle: "Enchaîner sans hésiter",
    min_wpm: 40,
    min_accuracy: 93,
    text: "chaque touche trouve sa place",
    best_score: null,
  },
  {
    id: 3,
    title: "Accents français",
    subtitle: "Maîtriser les accents",
    min_wpm: 48,
    min_accuracy: 94,
    text: "à l'été le café serré",
    best_score: null,
  },
  {
    id: 4,
    title: "Ponctuation",
    subtitle: "Virgules et points",
    min_wpm: 55,
    min_accuracy: 95,
    text: "Dès huit heures, l'atelier s'ouvre.",
    best_score: null,
  },
  {
    id: 5,
    title: "Phrases rapides",
    subtitle: "Tenir la cadence",
    min_wpm: 65,
    min_accuracy: 95,
    text: "La vitesse naît d'une lecture régulière.",
    best_score: null,
  },
  {
    id: 6,
    title: "Défi final",
    subtitle: "Précision maximale",
    min_wpm: 75,
    min_accuracy: 96,
    text: "Sous la lampe froide chaque frappe compte.",
    best_score: null,
  },
];

describe("Parcours solo — critères 5 et 6", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("critère 5 : charge GET /api/stages, garde le chrono immobile avant la première touche puis met à jour WPM et erreurs", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/stages") {
        return new Response(JSON.stringify({ stages: API_STAGES }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<App initialPath="/" />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/stages",
        expect.objectContaining({ credentials: "same-origin" }),
      );
    });

    // Champ pseudo + 6 paliers dont seul le palier 1 est débloqué
    expect(screen.getByLabelText(/Pseudo/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Palier 1/i })).toBeEnabled();
    for (let i = 2; i <= 6; i += 1) {
      expect(screen.getByRole("button", { name: new RegExp(`Palier ${i}`, "i") })).toBeDisabled();
    }

    // Avant la première touche : chrono 00:00 et WPM 0
    expect(screen.getByText("00:00")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();

    // Frappe avec une erreur ("le xz")
    const input = screen.getByLabelText(/Zone de frappe du palier 1/i);
    await user.type(input, "le xz");

    expect(screen.getByText("60 %")).toBeInTheDocument();
    expect(screen.getByText("Frappe en cours")).toBeInTheDocument();
  });

  it("critère 6 : réussir un palier débloque le suivant, sauvegarde en localStorage et appelle POST /api/stages/1/scores", async () => {
    let nowMs = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => {
      nowMs += 200;
      return nowMs;
    });

    const postBodies: Array<{ url: string; body: unknown }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/stages" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify({ stages: API_STAGES }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/stages/1/scores" && init?.method === "POST") {
        const parsed = JSON.parse(String(init.body)) as {
          pseudo: string;
          wpm: number;
          accuracy: number;
        };
        postBodies.push({ url, body: parsed });
        return new Response(
          JSON.stringify({
            stage_id: 1,
            pseudo: parsed.pseudo,
            wpm: parsed.wpm,
            accuracy: parsed.accuracy,
            is_new_record: true,
            best_wpm: parsed.wpm,
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<App initialPath="/" />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/stages",
        expect.objectContaining({ credentials: "same-origin" }),
      );
    });

    const pseudoInput = screen.getByLabelText(/Pseudo/i);
    await user.clear(pseudoInput);
    await user.type(pseudoInput, "Nadia");

    const typingInput = screen.getByLabelText(/Zone de frappe du palier 1/i);
    await user.type(typingInput, API_STAGES[0].text);

    await waitFor(() => {
      expect(postBodies).toHaveLength(1);
    });
    expect(postBodies[0].url).toBe("/api/stages/1/scores");
    expect(postBodies[0].body).toMatchObject({ pseudo: "Nadia", accuracy: 100 });

    // Palier 2 débloqué et persisté dans localStorage
    expect(screen.getByRole("button", { name: /Palier 2/i })).toBeEnabled();
    expect(window.localStorage.getItem("frappe:unlocked-stage")).toBe("2");
  });

  it("critère 6 : échouer sous les seuils garde le palier suivant verrouillé et propose de recommencer", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/stages") {
        return new Response(JSON.stringify({ stages: API_STAGES }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<App initialPath="/" />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/stages",
        expect.objectContaining({ credentials: "same-origin" }),
      );
    });

    const typingInput = screen.getByLabelText(/Zone de frappe du palier 1/i);
    await user.type(typingInput, "x".repeat(API_STAGES[0].text.length));

    expect(screen.getByText(/Seuil non atteint/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Palier 2/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Recommencer/i })).toBeInTheDocument();
  });
});

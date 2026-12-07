import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "@/App";

describe("Mode solo chronométré et ponctuation", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("propose 15 s, 30 s, 60 s et Ponctuation sans paliers, et garde le chrono immobile avant la première touche", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/solo/text")) {
        return new Response(
          JSON.stringify({
            duration: 30,
            punctuation: false,
            text: "calme jardin fenêtre étoile rivière clavier silence horizon",
            best_score: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<App initialPath="/" />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/solo/text?duration=30&punctuation=false",
        expect.objectContaining({ credentials: "same-origin" }),
      );
    });

    // Pas de paliers ; modes 15 s, 30 s, 60 s et Ponctuation visibles
    expect(screen.queryByRole("button", { name: /Palier 1/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /15\s*s/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /30\s*s/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /60\s*s/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ponctuation/i })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    // Chrono immobile à 00:30 et WPM 0 avant la première touche
    expect(screen.getByText("00:30")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();

    const input = screen.getByLabelText(/Zone de frappe chronométrée 30 secondes/i);
    await user.type(input, "calxz");
    expect(screen.getByText("60 %")).toBeInTheDocument();
    expect(screen.getByText("Frappe en cours")).toBeInTheDocument();
  });

  it("change la durée, active la ponctuation et renouvelle les mots sur Nouveaux mots", async () => {
    let callCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/solo/text")) {
        callCount += 1;
        const parsed = new URL(url, "http://localhost");
        const duration = Number(parsed.searchParams.get("duration") ?? "30");
        const punctuation = parsed.searchParams.get("punctuation") === "true";
        const text = punctuation
          ? `Dès huit heures, l'atelier ${callCount} s'ouvre : clavier prêt.`
          : `mots serie${callCount} calme vent soleil`;
        return new Response(
          JSON.stringify({ duration, punctuation, text, best_score: null }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<App initialPath="/" />);

    await waitFor(() => {
      expect(screen.getByLabelText("Texte à taper").textContent).toContain("serie1");
    });

    await user.click(screen.getByRole("button", { name: /15\s*s/i }));
    await waitFor(() => {
      expect(screen.getByText("00:15")).toBeInTheDocument();
      expect(screen.getByLabelText("Texte à taper").textContent).toContain("serie2");
    });

    await user.click(screen.getByRole("button", { name: /Ponctuation/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Ponctuation/i })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByLabelText("Texte à taper").textContent).toContain("Dès huit heures");
    });

    await user.click(screen.getByRole("button", { name: /Nouveaux mots/i }));
    await waitFor(() => {
      expect(screen.getByLabelText("Texte à taper").textContent).toContain("l'atelier 4");
    });
  });

  it("termine la manche quand le chrono atteint 0 et enregistre le score via POST /api/solo/scores", async () => {
    let fakePerfNow = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => fakePerfNow);

    const posted: unknown[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/solo/text")) {
        return new Response(
          JSON.stringify({
            duration: 15,
            punctuation: false,
            text: "le vent calme passe sur le sable clair puis le soir tombe",
            best_score: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/solo/scores" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as {
          duration: number;
          punctuation: boolean;
          pseudo: string;
          wpm: number;
          accuracy: number;
        };
        posted.push(body);
        return new Response(
          JSON.stringify({ ...body, is_new_record: true, best_wpm: body.wpm }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<App initialPath="/" />);

    await user.click(screen.getByRole("button", { name: /15\s*s/i }));
    await waitFor(() => {
      expect(screen.getByLabelText("Texte à taper").textContent).toContain("le vent calme");
    });

    const input = screen.getByLabelText(/Zone de frappe chronométrée 15 secondes/i);
    await user.type(input, "le vent calme passe");

    // Fait expirer les 15 secondes sur l'horloge monotone
    fakePerfNow += 15_500;

    await waitFor(() => {
      expect(screen.getByText(/Manche terminée/i)).toBeInTheDocument();
      expect(posted).toHaveLength(1);
    });
    expect(posted[0]).toMatchObject({
      duration: 15,
      punctuation: false,
      pseudo: "Camille",
      accuracy: 100,
    });
  });
});

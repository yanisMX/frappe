import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "@/App";

const STAGES_RESPONSE = {
  stages: [
    {
      id: 1,
      title: "Mots courts",
      subtitle: "Poser ses doigts sur la ligne de base",
      min_wpm: 30,
      min_accuracy: 92,
      text: "le vent calme passe vite",
      best_score: null,
    },
  ],
};

describe("Accessibilité clavier parcours solo — critère 1", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("critère 1 : Tab et Shift+Tab quittent la zone de frappe sans piège et Escape recommence la partie", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/stages") {
        return new Response(JSON.stringify(STAGES_RESPONSE), {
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

    const input = screen.getByLabelText(/Zone de frappe du palier 1/i);
    await user.type(input, "le ");
    expect(input).toHaveFocus();
    expect(input).toHaveValue("le ");

    // Tab doit déplacer le focus hors de la zone de frappe sans réinitialiser la saisie
    await user.tab();
    expect(input).not.toHaveFocus();
    expect(input).toHaveValue("le ");

    // Shift+Tab revient dans la zone de frappe, puis un second Shift+Tab en sort vers l'arrière
    await user.tab({ shift: true });
    expect(input).toHaveFocus();
    await user.tab({ shift: true });
    expect(input).not.toHaveFocus();

    // Escape recommence proprement la saisie sans piéger le clavier
    await user.click(input);
    expect(input).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(input).toHaveValue("");
    expect(screen.getByText("00:00")).toBeInTheDocument();

    // Indice clavier mis à jour sur Échap
    expect(screen.getByText("Échap")).toBeInTheDocument();
  });
});

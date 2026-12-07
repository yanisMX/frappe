import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "@/App";

describe("Accessibilité clavier mode chronométré", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Tab et Shift+Tab quittent la zone de frappe sans piège et Escape renouvelle les mots", async () => {
    let call = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/solo/text")) {
        call += 1;
        return new Response(
          JSON.stringify({
            duration: 30,
            punctuation: false,
            text: `tirage${call} vent calme passe vite sur le sable`,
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
      expect(screen.getByLabelText("Texte à taper").textContent).toContain("tirage1");
    });

    const input = screen.getByLabelText(/Zone de frappe chronométrée 30 secondes/i);
    await user.type(input, "tirage1 ");
    expect(input).toHaveFocus();
    expect(input).toHaveValue("tirage1 ");

    // Tab déplace le focus sans piéger le clavier ni effacer la saisie
    await user.tab();
    expect(input).not.toHaveFocus();
    expect(input).toHaveValue("tirage1 ");

    // Shift+Tab revient puis quitte vers l'arrière
    await user.tab({ shift: true });
    expect(input).toHaveFocus();
    await user.tab({ shift: true });
    expect(input).not.toHaveFocus();

    // Escape remet à zéro et tire de nouveaux mots
    await user.click(input);
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(input).toHaveValue("");
      expect(screen.getByLabelText("Texte à taper").textContent).toContain("tirage2");
    });
    expect(screen.getByText("00:30")).toBeInTheDocument();
    expect(screen.getByText("Échap")).toBeInTheDocument();
  });
});

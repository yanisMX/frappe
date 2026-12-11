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

  it("démarre dès la première touche sans clic souris et garde la première lettre grise tant qu'elle n'est pas réussie", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/solo/text")) {
        return new Response(
          JSON.stringify({
            duration: 30,
            punctuation: false,
            text: "clavier calme vent soleil",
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
      expect(screen.getByLabelText("Texte à taper").textContent).toContain("clavier");
    });

    // Avant toute frappe : la première lettre est grise (text-target), pas blanche (text-foreground)
    const passage = screen.getByLabelText("Texte à taper");
    const firstCharSpan = passage.children[0];
    expect(firstCharSpan.className).toContain("text-target");
    expect(firstCharSpan.className).not.toContain("text-foreground");

    // Sans jamais cliquer sur le texte : une simple touche clavier démarre la partie
    const input = screen.getByLabelText(/Zone de frappe chronométrée 30 secondes/i);
    expect(input).not.toHaveFocus();
    await user.keyboard("c");

    expect(input).toHaveFocus();
    expect(input).toHaveValue("c");
    expect(screen.getByText("Frappe en cours")).toBeInTheDocument();

    // Une fois réussie, la première lettre devient blanche ; la deuxième reste grise
    expect(passage.children[0].className).toContain("text-foreground");
    expect(passage.children[1].className).toContain("text-target");
    expect(passage.children[1].className).not.toContain("text-foreground");
  });

  it("n'intercepte pas la saisie dans le champ Pseudo et démarre après un clic sur un bouton de durée", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/solo/text")) {
        return new Response(
          JSON.stringify({
            duration: 15,
            punctuation: false,
            text: "matin brise horizon calme",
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

    const pseudoInput = screen.getByLabelText(/Pseudo/i);
    await user.clear(pseudoInput);
    await user.type(pseudoInput, "Nadia");
    expect(pseudoInput).toHaveValue("Nadia");
    expect(screen.queryByText("Frappe en cours")).not.toBeInTheDocument();

    // Après avoir cliqué sur 15 s (focus sur le bouton), taper une lettre lance directement le jeu
    await user.click(screen.getByRole("button", { name: /15\s*s/i }));
    await waitFor(() => {
      expect(screen.getByLabelText("Texte à taper").textContent).toContain("matin");
    });

    await user.keyboard("m");
    const typingInput = screen.getByLabelText(/Zone de frappe chronométrée 15 secondes/i);
    expect(typingInput).toHaveFocus();
    expect(typingInput).toHaveValue("m");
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

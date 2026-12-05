import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "@/App";

describe("Maquette frappe", () => {
  it("affiche la page d'accueil du parcours solo", () => {
    render(<App initialPath="/" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Parcours de frappe" }),
    ).toBeInTheDocument();
  });

  it("affiche la page des salons multijoueur", () => {
    render(<App initialPath="/multi" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Courses multijoueur" }),
    ).toBeInTheDocument();
  });

  it("affiche le salon de démonstration DEMO01", () => {
    render(<App initialPath="/salon/DEMO01" />);
    expect(screen.getByRole("heading", { level: 1, name: "Salon DEMO01" })).toBeInTheDocument();
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BackLink, PageHeader } from "@/components/shared/page-layout";
import { previousAppPath } from "@/lib/navigation-history";
import { getPageTitle, resetPageTitles, setPageTitle } from "@/lib/page-titles";
import { stubNavigationHistory } from "../test-utils";

const back = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back, replace }),
}));

describe("Bouton retour", () => {
  let history: ReturnType<typeof stubNavigationHistory> | null = null;

  beforeEach(() => {
    back.mockClear();
    replace.mockClear();
    resetPageTitles();
  });

  afterEach(() => {
    history?.restore();
    history = null;
  });

  it("sans historique, mène à la liste à la place de la fiche", () => {
    render(<BackLink href="/territoires" label="Retour aux territoires" />);

    const link = screen.getByRole("link", { name: "Retour aux territoires" });
    expect(link).toHaveAttribute("href", "/territoires");
    expect(previousAppPath()).toBeNull();
  });

  it("revient à la page d'où l'on vient, avec son titre", async () => {
    setPageTitle("/personnes/p1", "Jean Dupont");
    history = stubNavigationHistory([
      "/territoires",
      "/personnes/p1",
      "/territoires/t1",
    ]);
    render(<BackLink href="/territoires" label="Retour aux territoires" />);

    const link = screen.getByRole("link", { name: "Retour : Jean Dupont" });
    expect(link).toHaveAttribute("href", "/personnes/p1");
    expect(link).toHaveTextContent("Jean Dupont");

    await userEvent.click(link);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("garde les paramètres de la page précédente et, sans titre connu, prend celui de la rubrique", () => {
    history = stubNavigationHistory([
      "/territoires/retards?ville=Rennes",
      "/territoires/t1",
    ]);
    render(<BackLink href="/territoires" label="Retour aux territoires" />);

    expect(
      screen.getByRole("link", { name: "Retour : Territoires en retard" })
    ).toHaveAttribute("href", "/territoires/retards?ville=Rennes");
  });

  it("un Ctrl-clic ouvre la page précédente comme un lien, sans revenir en arrière", () => {
    history = stubNavigationHistory(["/personnes/p1", "/territoires/t1"]);
    render(<BackLink href="/territoires" label="Retour aux territoires" />);

    fireEvent.click(screen.getByRole("link"), { ctrlKey: true });
    expect(back).not.toHaveBeenCalled();
  });

  it("ne ramène jamais à la page de connexion", () => {
    history = stubNavigationHistory(["/login", "/territoires/t1"]);
    render(<BackLink href="/territoires" label="Retour aux territoires" />);

    expect(
      screen.getByRole("link", { name: "Retour aux territoires" })
    ).toHaveAttribute("href", "/territoires");
  });

  it("suit l'historique quand on change de page, retour par geste compris", async () => {
    history = stubNavigationHistory(["/territoires/t1"]);
    render(<BackLink href="/territoires" label="Retour aux territoires" />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/territoires");

    // Notification différée (cf. subscribeToHistory) : act asynchrone
    await act(async () => history!.navigate(["/personnes", "/territoires/t1"]));

    expect(screen.getByRole("link")).toHaveAttribute("href", "/personnes");
    expect(screen.getByRole("link")).toHaveTextContent("Personnes");
  });

  it("l'en-tête de page retient son titre pour le bouton retour des pages suivantes", () => {
    window.history.replaceState(null, "", "/personnes/p1");
    render(<PageHeader title="Jean Dupont" />);

    expect(getPageTitle("/personnes/p1")).toBe("Jean Dupont");
    window.history.replaceState(null, "", "/");
  });
});

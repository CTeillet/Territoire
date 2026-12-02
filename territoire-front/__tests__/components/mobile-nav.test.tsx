import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MobileTabBar } from "@/components/mobile-nav/mobile-tab-bar";
import { MobileTopBar } from "@/components/mobile-nav/mobile-top-bar";
import { resetPageTitles, setPageTitle } from "@/lib/page-titles";
import { mockApi, renderWithRole, stubNavigationHistory } from "../test-utils";

let pathname = "/";
const back = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ back, push: vi.fn(), replace: vi.fn() }),
}));

const PENDING = "GET /api/demandes-territoire/en-attente/nombre";

describe("Barres du téléphone", () => {
  let history: ReturnType<typeof stubNavigationHistory> | null = null;

  beforeEach(() => {
    vi.restoreAllMocks();
    back.mockClear();
    resetPageTitles();
    pathname = "/";
    // Largeur d'un iPhone : la barre d'onglets est affichée (et demande le nombre de demandes)
    window.innerWidth = 390;
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    history?.restore();
    history = null;
    window.innerWidth = 1024;
  });

  describe("barre d'onglets", () => {
    it("affiche les rubriques principales, « Plus » et les demandes en attente", async () => {
      mockApi({ [PENDING]: 3 });
      renderWithRole(<MobileTabBar />, "GESTIONNAIRE");

      const bar = screen.getByRole("navigation", { name: "Rubriques" });
      const links = within(bar).getAllByRole("link");
      expect(links.map((link) => link.textContent)).toEqual([
        "Accueil",
        "Territoires",
        "Personnes",
        expect.stringContaining("Demandes"),
        "Plus",
      ]);
      expect(links.map((link) => link.getAttribute("href"))).toEqual([
        "/",
        "/territoires",
        "/personnes",
        "/demandes",
        "/plus",
      ]);
      expect(
        await within(bar).findByLabelText("3 en attente")
      ).toHaveTextContent("3");
    });

    it("sans les demandes pour un rôle qui ne les traite pas", () => {
      renderWithRole(<MobileTabBar />, "UTILISATEUR");

      expect(screen.queryByRole("link", { name: /Demandes/ })).toBeNull();
      expect(screen.getAllByRole("link")).toHaveLength(4);
    });

    it("met en avant l'onglet de la page, « Plus » pour les rubriques qui y sont rangées", () => {
      pathname = "/territoires/retards";
      renderWithRole(<MobileTabBar />, "UTILISATEUR");

      expect(screen.getByRole("link", { name: "Plus" })).toHaveAttribute(
        "aria-current",
        "page"
      );
      expect(
        screen.getByRole("link", { name: "Territoires" })
      ).not.toHaveAttribute("aria-current");
    });

    it("toucher l'onglet de la page affichée remonte en haut au lieu de rouvrir la page", () => {
      pathname = "/territoires";
      const scrollTo = vi.fn();
      window.scrollTo = scrollTo;
      renderWithRole(<MobileTabBar />, "UTILISATEUR");

      const tab = screen.getByRole("link", { name: "Territoires" });
      const event = fireEvent.click(tab);

      expect(event).toBe(false); // navigation annulée
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    });

    it("n'apparaît pas avant la connexion", () => {
      const { container } = renderWithRole(<MobileTabBar />, null);

      expect(container).toBeEmptyDOMElement();
    });
  });

  describe("barre du haut", () => {
    it("sur une fiche, le retour mène à la page d'où l'on vient, avec son titre", async () => {
      pathname = "/personnes/p1";
      setPageTitle("/territoires/t1", "Territoire R-12");
      history = stubNavigationHistory(["/territoires/t1", "/personnes/p1"]);
      renderWithRole(<MobileTopBar />, "UTILISATEUR");

      const link = screen.getByRole("link", {
        name: "Retour : Territoire R-12",
      });
      expect(link).toHaveAttribute("href", "/territoires/t1");
      await userEvent.click(link);
      expect(back).toHaveBeenCalledTimes(1);
    });

    it("sans historique, le retour d'une rubrique rangée sous « Plus » y ramène", () => {
      pathname = "/statistiques";
      renderWithRole(<MobileTopBar />, "UTILISATEUR");

      expect(
        screen.getByRole("link", { name: "Retour : Plus" })
      ).toHaveAttribute("href", "/plus");
    });

    it("pas de bouton retour sur la page d'un onglet", () => {
      pathname = "/territoires";
      history = stubNavigationHistory(["/personnes", "/territoires"]);
      renderWithRole(<MobileTopBar />, "UTILISATEUR");

      expect(screen.queryByRole("link")).toBeNull();
      expect(
        screen.getByRole("button", { name: "Recherche rapide" })
      ).toBeInTheDocument();
    });

    it("affiche le titre de la page quand son grand titre passe sous la barre", () => {
      pathname = "/personnes/p1";
      const main = document.createElement("main");
      const heading = document.createElement("h1");
      heading.textContent = "Jean Dupont";
      main.appendChild(heading);
      document.body.appendChild(main);
      let headingBottom = 120;
      heading.getBoundingClientRect = () =>
        ({ bottom: headingBottom }) as DOMRect;
      setPageTitle("/personnes/p1", "Jean Dupont");
      renderWithRole(<MobileTopBar />, "UTILISATEUR");

      const title = screen.getByText("Jean Dupont", { selector: "p" });
      expect(title).toHaveAttribute("aria-hidden", "true");

      headingBottom = -10;
      act(() => {
        window.scrollY = 200;
        window.dispatchEvent(new Event("scroll"));
      });
      expect(title).toHaveAttribute("aria-hidden", "false");

      main.remove();
      window.scrollY = 0;
    });

    it("n'apparaît pas avant la connexion", () => {
      pathname = "/personnes/p1";
      const { container } = renderWithRole(<MobileTopBar />, null);

      expect(container).toBeEmptyDOMElement();
    });
  });
});

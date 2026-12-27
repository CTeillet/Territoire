import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HousingMap } from "@/components/housing/map/housing-map";
import { hasWebGL } from "@/lib/ign-plan";
import { setCachedMapThemes } from "@/lib/map-themes";
import { DEFAULT_MAP_THEMES } from "@/models/map-view";
import { jsonResponse, mockApi, renderWithStore } from "../test-utils";
import { housingGroup } from "../mocks/housing";
import { mapData } from "../mocks/housing-map";

const canvas = vi.hoisted(() => vi.fn());
vi.mock("@/components/housing/map/housing-map-canvas", () => ({
  default: (props: unknown) => {
    canvas(props);
    return <div data-testid="carte" />;
  },
}));
vi.mock("@/lib/ign-plan", async (original) => ({
  ...(await original<typeof import("@/lib/ign-plan")>()),
  hasWebGL: vi.fn(),
}));

const detail = {
  group: housingGroup({ id: "b1", addresses: ["1 Rue Haute"] }),
  geometry: null,
  territories: [],
  sources: [],
  hypotheses: [],
  breakdown: { constructions: [{ id: "c1" }, { id: "c2" }], addresses: [] },
  history: [],
};
const place = {
  buildingId: "b1",
  label: "1 Rue Haute 91200 Athis-Mons",
  category: "PROPOSAL",
  reliability: "LOW",
  bounds: [2.37, 48.7, 2.38, 48.71],
};
const last = () => canvas.mock.calls.at(-1)![0];

const show = (search = "") =>
  renderWithStore(
    <HousingMap search={search} filter="ALL" toolbar={<p>Outils</p>} />,
    "ADMIN"
  );

describe("Carte du contrôle des logements", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    canvas.mockClear();
    vi.mocked(hasWebGL).mockReturnValue(true);
    setCachedMapThemes({ maps: DEFAULT_MAP_THEMES });
  });

  it("renvoie à la liste sur un appareil sans WebGL", () => {
    vi.mocked(hasWebGL).mockReturnValue(false);
    const api = mockApi({});
    show();
    expect(screen.getByText(/La liste donne les mêmes/)).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });

  it("dit pourquoi la carte ne s'ouvre pas", async () => {
    mockApi({
      "GET /api/logements/carte": () =>
        jsonResponse({ message: "Aucune donnée" }, 500),
    });
    show();
    expect(await screen.findByText("Carte indisponible")).toBeInTheDocument();
  });

  it("choisit le fond, les couches et les états par la légende", async () => {
    mockApi({ "GET /api/logements/carte": mapData() });
    show();
    await screen.findByTestId("carte");
    expect(screen.getByRole("checkbox", { name: /Compté/ })).toBeChecked();
    expect(screen.getByText(/1\s200/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("checkbox", { name: /Compté/ }));
    expect(last().categories).not.toContain("COUNTED");
    await userEvent.click(
      screen.getByRole("button", { name: "Tout afficher" })
    );
    expect(last().categories).toHaveLength(9);
    await userEvent.click(screen.getByRole("button", { name: "Tout masquer" }));
    expect(last().categories).toEqual([]);

    await userEvent.click(
      screen.getByRole("checkbox", { name: "Limites des pâtés" })
    );
    expect(last().layers).toEqual(["OUTLINES", "BUILDINGS", "NAMES"]);
    await userEvent.click(
      screen.getByRole("radio", { name: "Photos aériennes" })
    );
    expect(last().background).toBe("PHOTOS");
  });

  it("passe aux photos quand le plan IGN est injoignable", async () => {
    mockApi({ "GET /api/logements/carte": mapData() });
    show();
    await screen.findByTestId("carte");
    last().onPlanError();
    await waitFor(() => expect(last().background).toBe("PHOTOS"));
    expect(screen.getByRole("radio", { name: "Plan IGN" })).toBeDisabled();
  });

  it("mène à une adresse ou à un territoire, puis montre le bâtiment", async () => {
    mockApi({
      "GET /api/logements/carte": mapData(),
      "GET /api/logements/carte/recherche": [place],
      "GET /api/logements/batiments/b1": detail,
    });
    const { unmount } = show("haute");
    await userEvent.click(await screen.findByRole("button", { name: /1 Rue/ }));
    expect(last().focus).toEqual({ bounds: place.bounds });
    expect(last().selectedId).toBe("b1");
    expect(
      screen.queryByRole("list", { name: "Résultats de la recherche" })
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText("Groupe de 2 constructions")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Voir le bâtiment/ })
    ).toHaveAttribute("href", expect.stringContaining("b1"));
    await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(last().selectedId).toBeNull();
    unmount();

    show("r-12");
    await userEvent.click(
      await screen.findByRole("button", { name: /Territoire R-12/ })
    );
    expect(last().focus.bounds[0]).toBe(2.37);
    expect(last().selectedId).toBeNull();
  });

  it("explique une recherche trop courte, vide ou en échec", async () => {
    mockApi({
      "GET /api/logements/carte": mapData(),
      "GET /api/logements/carte/recherche": [],
    });
    const { unmount } = show("zz");
    expect(await screen.findByText(/Trois caractères/)).toBeInTheDocument();
    unmount();
    const second = show("zzz");
    expect(
      await screen.findByText("Aucun territoire ni bâtiment.")
    ).toBeInTheDocument();
    second.unmount();
    mockApi({
      "GET /api/logements/carte": mapData(),
      "GET /api/logements/carte/recherche": () => jsonResponse({}, 500),
    });
    show("zzz");
    expect(
      await screen.findByText("La recherche d'adresse a échoué")
    ).toBeInTheDocument();
  });

  it("signale un bâtiment qui ne se charge pas", async () => {
    mockApi({
      "GET /api/logements/carte": mapData(),
      "GET /api/logements/batiments/b1": () => jsonResponse({}, 500),
    });
    show();
    await screen.findByTestId("carte");
    last().onSelect({ id: "b1", category: "COUNTED", reliability: null });
    const panel = await screen.findByRole("region", {
      name: "Bâtiment choisi",
    });
    await waitFor(() =>
      expect(panel).not.toHaveTextContent("Chargement du bâtiment")
    );
  });

  it("s'ouvre en plein écran et en sort avec Échap", async () => {
    mockApi({ "GET /api/logements/carte": mapData() });
    show();
    await screen.findByTestId("carte");
    await userEvent.click(screen.getByRole("button", { name: "Plein écran" }));
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByText("Outils")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Plein écran" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });
});

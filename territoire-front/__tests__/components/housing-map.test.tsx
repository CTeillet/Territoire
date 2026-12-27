import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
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
  breakdown: {
    constructions: [{ id: "c1", height: 17.2 }, { id: "c2" }],
    addresses: [],
  },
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

const onQueue = vi.fn();
const onChanged = vi.fn();
const groups = ["b1", "corrige", "b2", "b3"].map((id) => housingGroup({ id }));
type Props = Parameters<typeof HousingMap>[0];

const show = (extra: Partial<Props> = {}) =>
  renderWithStore(
    <HousingMap
      search=""
      filter="ALL"
      toolbar={<p>Outils</p>}
      groups={groups}
      review={null}
      target={null}
      onQueue={onQueue}
      onChanged={onChanged}
      {...extra}
    />,
    "ADMIN"
  );
const placeOf = (id: string, extra = {}) => ({
  [`GET /api/logements/carte/batiments/${id}`]: {
    ...place,
    buildingId: id,
    ...extra,
  },
});
const detailOf = (id: string) => ({
  [`GET /api/logements/batiments/${id}`]: {
    ...detail,
    group: housingGroup({ id }),
  },
});
const all = {
  "GET /api/logements/carte": () => jsonResponse(mapData()),
  ...detailOf("b1"),
  ...detailOf("b2"),
  ...detailOf("b3"),
  ...detailOf("fait"),
};
const button = (name: string) => screen.getByRole("button", { name });

describe("Carte du contrôle des logements", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    canvas.mockClear();
    vi.mocked(hasWebGL).mockReturnValue(true);
    setCachedMapThemes({ maps: DEFAULT_MAP_THEMES });
    sessionStorage.clear();
    onQueue.mockClear();
    onChanged.mockClear();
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

  it("passe en relief, l'explique dans la légende et s'en souvient", async () => {
    mockApi({ "GET /api/logements/carte": mapData() });
    const { unmount } = show();
    await screen.findByTestId("carte");
    expect(last().relief).toBe(false);
    expect(screen.queryByText(/hauteur supposée/)).not.toBeInTheDocument();
    await userEvent.click(button("Relief"));
    expect(last().relief).toBe(true);
    expect(screen.getByText(/hauteur supposée/)).toBeInTheDocument();
    unmount();
    show();
    await screen.findByTestId("carte");
    expect(last().relief).toBe(true);
    expect(button("Relief")).toHaveAttribute("aria-pressed", "true");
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
    const { unmount } = show({ search: "haute" });
    await userEvent.click(await screen.findByRole("button", { name: /1 Rue/ }));
    expect(last().focus).toEqual({ bounds: place.bounds });
    expect(last().selectedId).toBe("b1");
    expect(
      screen.queryByRole("list", { name: "Résultats de la recherche" })
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText(
        "Groupe de 2 constructions · Hauteur : environ 17 m"
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Voir le bâtiment/ })
    ).toHaveAttribute("href", expect.stringContaining("b1"));
    await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(last().selectedId).toBeNull();
    unmount();

    show({ search: "r-12" });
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
    const { unmount } = show({ search: "zz" });
    expect(await screen.findByText(/Trois caractères/)).toBeInTheDocument();
    unmount();
    const second = show({ search: "zzz" });
    expect(
      await screen.findByText("Aucun territoire ni bâtiment.")
    ).toBeInTheDocument();
    second.unmount();
    mockApi({
      "GET /api/logements/carte": mapData(),
      "GET /api/logements/carte/recherche": () => jsonResponse({}, 500),
    });
    show({ search: "zzz" });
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

  it("parcourt les bâtiments à traiter, une seule fois chacun, en recentrant", async () => {
    mockApi(all);
    show();
    await screen.findByTestId("carte");
    // « corrige » est dans la liste, mais ne demande plus rien
    expect(onQueue).toHaveBeenLastCalledWith(["b1", "b2", "b3"]);
    expect(screen.getByText("3 à traiter")).toBeInTheDocument();
    expect(button("Bâtiment précédent")).toBeDisabled();

    await userEvent.click(button("Bâtiment suivant"));
    expect(screen.getByText("1 sur 3")).toBeInTheDocument();
    expect(last().focus.bounds).toEqual(mapData().pending[0].bounds);
    await userEvent.click(button("Bâtiment suivant"));
    await userEvent.click(button("Bâtiment suivant"));
    expect(last().selectedId).toBe("b3");
    expect(button("Bâtiment suivant")).toBeDisabled();
    await userEvent.click(button("Bâtiment précédent"));
    expect(last().selectedId).toBe("b2");

    await userEvent.click(button("À traiter"));
    expect(last().pendingOnly).toBe(true);
    // Un état masqué par la légende n'est pas parcouru
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Contradiction/ })
    );
    expect(screen.getByText("2 sur 2")).toBeInTheDocument();
  });

  it("met en évidence chaque territoire d'un bâtiment partagé", async () => {
    const [base] = housingGroup().territories;
    mockApi({
      ...all,
      "GET /api/logements/batiments/b2": {
        ...detail,
        group: housingGroup({
          id: "b2",
          territories: [
            { ...base, id: "t1", name: "R-12", distanceMeters: 0 },
            { ...base, id: "t2", name: "Commerces", distanceMeters: 0 },
            { ...base, id: "t3", name: "Voisin", distanceMeters: 8 },
          ],
        }),
      },
    });
    show();
    await screen.findByTestId("carte");
    last().onSelect({ id: "b2", category: "PROPOSAL", reliability: null });
    const choices = within(
      await screen.findByRole("group", {
        name: "Territoire à mettre en évidence",
      })
    );
    expect(choices.getAllByRole("button")).toHaveLength(2);
    const before = last().focus;
    await userEvent.click(choices.getByRole("button", { name: "R-12" }));
    expect(last().territory.id).toBe("t1");
    expect(last().focus).toBe(before);
    expect(screen.getByText("2 sur 2")).toBeInTheDocument();
    // Le même bâtiment, vu de son autre territoire
    await userEvent.click(choices.getByRole("button", { name: "Commerces" }));
    expect(last().territory.id).toBe("t2");
    expect(screen.getByText("1 sur 2")).toBeInTheDocument();
    await userEvent.click(button("Ne plus mettre ce territoire en évidence"));
    expect(last().territory).toBeNull();
  });

  it("se rouvre telle qu'on l'a laissée au retour d'une fiche", async () => {
    mockApi({ ...all, ...placeOf("b2", { category: "CORRECTED" }) });
    const { unmount } = show();
    await screen.findByTestId("carte");
    await userEvent.click(
      screen.getByRole("radio", { name: "Photos aériennes" })
    );
    await userEvent.click(screen.getByRole("checkbox", { name: /Compté/ }));
    await userEvent.click(button("À traiter"));
    await userEvent.click(button("Plein écran"));
    last().onSelect({ id: "b2", category: "PROPOSAL", reliability: null });
    const camera = { center: [2.4, 48.7], zoom: 17 };
    await waitFor(() => expect(last().selectedId).toBe("b2"));
    last().onCamera(camera);
    unmount();

    show();
    await screen.findByTestId("carte");
    expect(last()).toMatchObject({
      camera,
      background: "PHOTOS",
      pendingOnly: true,
      selectedId: "b2",
      focus: null,
    });
    expect(last().categories).not.toContain("COUNTED");
    expect(button("Quitter le plein écran")).toBeInTheDocument();
    // L'état relu, pas celui d'avant la correction
    expect(
      within(screen.getByRole("region")).getByText("Corrigé à la main")
    ).toBeInTheDocument();
  });

  it("reprend après le dernier bâtiment traité, sorti de la liste entre-temps", async () => {
    mockApi({ ...all, ...placeOf("fait", { category: "CORRECTED" }) });
    show({
      review: {
        category: "shared",
        filter: "ALL",
        search: "",
        ids: ["b1", "fait", "b2", "b3"],
        last: "fait",
      },
    });
    await screen.findByTestId("carte");
    expect(last().selectedId).toBe("fait");
    expect(last().focus).toEqual({ bounds: place.bounds });
    await userEvent.click(button("Bâtiment suivant"));
    expect(last().selectedId).toBe("b2");
  });

  it("montre le bâtiment ou le territoire demandé par une fiche", async () => {
    const error = vi.spyOn(toast, "error");
    mockApi({
      ...all,
      ...placeOf("b1"),
      "GET /api/logements/carte/batiments/absent": () => jsonResponse({}, 404),
    });
    const building = show({ target: { buildingId: "b1", territoryId: null } });
    await screen.findByTestId("carte");
    expect(last().selectedId).toBe("b1");
    expect(last().focus).toEqual({ bounds: place.bounds });
    building.unmount();

    const area = show({ target: { buildingId: null, territoryId: "t1" } });
    await screen.findByTestId("carte");
    expect(last().territory.id).toBe("t1");
    expect(last().focus.bounds[0]).toBe(2.37);
    expect(last().selectedId).toBeNull();
    area.unmount();
    expect(error).not.toHaveBeenCalled();

    const missing = show({
      target: { buildingId: null, territoryId: "absent" },
    });
    await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
    missing.unmount();
    show({ target: { buildingId: "absent", territoryId: null } });
    await waitFor(() => expect(error).toHaveBeenCalledTimes(2));
  });

  it("se met à jour quand on y revient après une correction faite ailleurs", async () => {
    let version = "v1";
    mockApi({
      ...all,
      "GET /api/logements/carte": () => jsonResponse(mapData({ version })),
      ...placeOf("b1", { category: "CORRECTED" }),
    });
    show();
    await screen.findByTestId("carte");
    await userEvent.click(button("Bâtiment suivant"));
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onChanged).not.toHaveBeenCalled();
    version = "v2";
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(last().data.version).toBe("v2"));
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(
      within(screen.getByRole("region")).getByText("Corrigé à la main")
    ).toBeInTheDocument();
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

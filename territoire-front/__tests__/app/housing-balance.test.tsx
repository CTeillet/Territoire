import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import HousingControlPage from "@/app/(app)/territoires/logements/page";
import { hasWebGL } from "@/lib/ign-plan";
import { downloadFile } from "@/lib/file-share";
import { readHousingReview } from "@/lib/housing-review";
import { TerritoryType } from "@/models/territory-type";
import { jsonResponse, mockApi, renderWithStore } from "../test-utils";
import { housingGroup, housingOverview } from "../mocks/housing";
import { mapData, mapTerritory } from "../mocks/housing-map";
import {
  communeBalance,
  housingBalance,
  territoryBalance,
} from "../mocks/housing-balance";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/file-share", async (original) => ({
  ...(await original<typeof import("@/lib/file-share")>()),
  downloadFile: vi.fn(),
}));
vi.mock("@/lib/ign-plan", async (original) => ({
  ...(await original<typeof import("@/lib/ign-plan")>()),
  hasWebGL: vi.fn(() => false),
}));
vi.mock("@/components/housing/balance/balance-map-canvas", () => ({
  default: ({
    content,
    bounds,
    onSelect,
  }: {
    content: { ecarts: { features: { properties: { id: string } }[] } };
    bounds: number[];
    onSelect: (id: string | null) => void;
  }) => (
    <div>
      <output aria-label="Emprise">{bounds.join(" ")}</output>
      {content.ecarts.features.map(({ properties: { id } }) => (
        <button key={id} onClick={() => onSelect(id)}>
          Toucher {id}
        </button>
      ))}
    </div>
  ),
}));
const router = { push: vi.fn() };
let params = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/territoires/logements",
  useSearchParams: () => params,
}));

const control = {
  overview: housingOverview(),
  shared: [],
  overflow: [],
  nearby: [],
  business: [],
  corrected: [],
  review: [],
  suspended: [],
};

const balance = housingBalance({
  communes: [
    communeBalance("Athis", {
      ALL: { buildings: 1, housing: 1000 },
      ASSIGNED: { buildings: 1, housing: 1000 },
    }),
    communeBalance(
      "Juvisy",
      {
        ALL: { buildings: 9, housing: 500 },
        ASSIGNED: { buildings: 6, housing: 400 },
        TO_DISTRIBUTE: { buildings: 1, housing: 40 },
        OUTSIDE: { buildings: 2, housing: 60 },
        UNKNOWN: { buildings: 3, housing: 0 },
      },
      { sourceHousing: 495, unknownInside: 1 }
    ),
  ],
  territories: [
    ...[40, 90, 100, 110, 200].map((n) => territoryBalance(n)),
    territoryBalance(
      20,
      { type: TerritoryType.BUILDING },
      { status: "PARTIAL", unknownToCheck: 1 }
    ),
    territoryBalance(
      5,
      {},
      { status: "TO_DISTRIBUTE", sharedBuildings: 1, sharedHousing: 40 }
    ),
    territoryBalance(1000, { city: "Athis" }),
  ],
});

const render = async (extra = {}) => {
  const api = mockApi({
    "GET /api/logements/controle": control,
    "GET /api/logements/bilan": balance,
    ...extra,
  });
  const view = renderWithStore(<HousingControlPage />, "SUPERVISEUR");
  return { api, ...view };
};
const card = (title: string) => screen.getByText(title).parentElement!;
const category = (name: RegExp) => screen.getByRole("button", { name });

describe("Bilan des logements", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.mocked(hasWebGL).mockReturnValue(false);
    sessionStorage.clear();
    window.history.replaceState(null, "", "/territoires/logements");
    params = new URLSearchParams("vue=bilan");
  });

  it("compte chaque logement une fois, pour toutes les communes puis pour une", async () => {
    await render();
    await screen.findByText("Couverture des territoires");
    expect(card("Logements de référence")).toHaveTextContent(/1\s500/);
    expect(card("Logements de référence")).toHaveTextContent(
      "dont +5 par correction"
    );
    await userEvent.selectOptions(screen.getByLabelText("Commune"), "Juvisy");
    expect(card("Logements de référence")).toHaveTextContent("500");
    expect(card("Couverture des territoires")).toHaveTextContent("90,9 %");
    expect(card("Bâtiments au nombre inconnu")).toHaveTextContent(
      "dont 1 dans les territoires"
    );
    expect(window.location.search).toBe("?vue=bilan&commune=Juvisy");
  });

  it("classe les territoires sans juger petit un territoire incomplet", async () => {
    await render();
    await screen.findByText("Équilibre des territoires");
    // Médiane de Juvisy : 95 logements, territoire incomplet compris
    expect(category(/^Très petit/)).toHaveTextContent("Très petit1");
    expect(category(/^À confirmer/)).toHaveTextContent("À confirmer1");
    expect(category(/^Équilibré/)).toHaveTextContent("Équilibré3");
    expect(category(/^Très grand/)).toHaveTextContent("Très grand1");
    expect(screen.getByText(/7 territoires sur 8/)).toBeInTheDocument();
    expect(screen.getByText(/total est un minimum/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Strict" }));
    expect(screen.getByText(/6 territoires sur 8/)).toBeInTheDocument();
    expect(category(/^À confirmer/)).toHaveTextContent("À confirmer0");

    await userEvent.click(
      screen.getByRole("button", { name: /territoires non classés/ })
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Résidence à répartir")
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Trop peu de territoires à comparer")
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Nombres inconnus")).toBeInTheDocument();
  });

  it("essaie un objectif sans toucher aux réglages", async () => {
    const { api } = await render();
    await userEvent.selectOptions(
      await screen.findByLabelText("Comparer à"),
      "TARGET"
    );
    expect(
      screen.getByText(/Indiquez un objectif pour classer/)
    ).toBeInTheDocument();
    const [target] = screen.getAllByLabelText("Objectif (logements)");
    fireEvent.change(target, { target: { value: "0" } });
    expect(screen.getAllByText(/Un nombre entier/)).toHaveLength(2);
    fireEvent.change(target, { target: { value: "200" } });
    expect(category(/^Équilibré/)).toHaveTextContent("Équilibré1");
    expect(category(/^Petit/)).toHaveTextContent("Petit2");
    expect(window.location.search).toContain("objectif=200");
    expect(api.mock.calls.every(([, init]) => !init?.body)).toBe(true);
  });

  it("ouvre les territoires derrière un graphique, et le classement", async () => {
    await render();
    await screen.findByText("Distribution");
    await userEvent.click(screen.getByRole("button", { name: /^Maximum/ }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("link", { name: "T-1000" })
    ).toHaveAttribute("href", "/territoires/t1000");
    expect(
      within(dialog).getByRole("link", { name: "Voir T-1000 sur la carte" })
    ).toHaveAttribute("href", "/territoires/logements?territoire=t1000");
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );

    await userEvent.click(
      screen.getByRole("button", { name: /^Juvisy : 6 territoires/ })
    );
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "6 territoires"
    );
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      screen.getByRole("button", { name: /^Athis : 1 territoire, trop peu/ })
    );
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      screen.getByRole("button", { name: /logements ou plus : 1 territoire/ })
    );
    await userEvent.keyboard("{Escape}");

    // Le territoire incomplet n'est pas dans les plus petits
    const ranking = screen.getAllByRole("listitem");
    expect(ranking.some((li) => li.textContent?.startsWith("T-20"))).toBe(true);
    await userEvent.click(screen.getByRole("tab", { name: "Plus petits" }));
    expect(
      screen.queryByRole("link", { name: /^T-20\D/ })
    ).not.toBeInTheDocument();
  });

  it("ouvre les bâtiments d'un poste, les cherche et garde leur ordre pour les fiches", async () => {
    const page = (init: number) => ({
      total: 60,
      totalHousing: 90,
      page: init,
      pageSize: 50,
      groups: [housingGroup({ id: `b${init}`, addresses: [`${init} Quai`] })],
    });
    const { api } = await render({
      "GET /api/logements/bilan/batiments": () =>
        page(
          Number(
            new URLSearchParams(
              String(api.mock.calls.at(-1)![0]).split("?")[1]
            ).get("page")
          )
        ),
    });
    await userEvent.selectOptions(
      await screen.findByLabelText("Commune"),
      "Juvisy"
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Voir le détail : Hors territoire" })
    );
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("0 Quai")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Hors territoire, Juvisy");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Suivant" })
    );
    expect(await within(dialog).findByText("1 Quai")).toBeInTheDocument();
    expect(String(api.mock.calls.at(-1)![0])).toBe(
      "/api/logements/bilan/batiments?poste=OUTSIDE&commune=Juvisy&recherche=&page=1"
    );
    expect(window.location.search).toContain("liste=poste-OUTSIDE&page=1");
    await waitFor(() =>
      expect(readHousingReview()).toMatchObject({
        view: "balance",
        ids: ["b1"],
      })
    );
    await userEvent.type(
      within(dialog).getByRole("searchbox", { name: "Rechercher une adresse" }),
      "bas"
    );
    await waitFor(() =>
      expect(String(api.mock.calls.at(-1)![0])).toContain(
        "recherche=bas&page=0"
      )
    );
  });

  it("simule le nombre de territoires de chaque commune", async () => {
    await render();
    await screen.findByText(/Indiquez un objectif pour lancer/);
    fireEvent.change(screen.getByLabelText("Objectif (logements)"), {
      target: { value: "80" },
    });
    const juvisy = () =>
      screen.getByRole("rowheader", { name: "Juvisy" }).closest("tr")!;
    // 440 logements : 5,5 territoires de 80 pour 7 actuels
    expect(juvisy()).toHaveTextContent("≥ 440");
    expect(juvisy()).toHaveTextContent("≥ 6");
    expect(juvisy()).toHaveTextContent("5 à 7");
    expect(juvisy()).toHaveTextContent("≥ −1");
    expect(
      screen.getByRole("rowheader", { name: "Total" }).closest("tr")
    ).toHaveTextContent("≥ 19");
    await userEvent.selectOptions(
      screen.getByLabelText("Logements retenus"),
      "COMMUNE"
    );
    expect(juvisy()).toHaveTextContent("≥ 500");
    expect(window.location.search).toContain("objectif=80&perimetre=COMMUNE");

    // Même objectif en haut de page, sans perdre une saisie en cours
    await userEvent.selectOptions(
      screen.getByLabelText("Comparer à"),
      "TARGET"
    );
    const [top, bottom] = screen.getAllByLabelText("Objectif (logements)");
    fireEvent.change(top, { target: { value: "" } });
    expect(bottom).toHaveValue(null);

    fireEvent.change(top, { target: { value: "80" } });
    await userEvent.click(
      screen.getByRole("button", { name: "Voir les territoires de Juvisy" })
    );
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "7 territoires"
    );
  });

  it("montre les écarts sur la carte et le détail du territoire touché", async () => {
    vi.mocked(hasWebGL).mockReturnValue(true);
    const { api } = await render({
      "GET /api/logements/carte": mapData({
        territories: [
          mapTerritory({ id: "t200" }),
          mapTerritory({ id: "t20" }),
          mapTerritory({ id: "t5" }),
          mapTerritory({
            id: "t1000",
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [3, 48],
                  [3.1, 48],
                  [3.1, 48.1],
                  [3, 48],
                ],
              ],
            },
          }),
        ],
      }),
    });
    await userEvent.click(
      await screen.findByRole("button", { name: "Toucher t200" })
    );
    const detail = screen.getByRole("group", { name: "Territoire choisi" });
    expect(detail).toHaveTextContent("Très grand, 211 % de 95");
    expect(
      within(detail).getByRole("link", { name: "Voir ses bâtiments" })
    ).toHaveAttribute("href", "/territoires/logements?territoire=t200");
    expect(window.location.search).toContain("choisi=t200");
    await userEvent.click(screen.getByRole("button", { name: "Toucher t5" }));
    expect(
      screen.getByRole("group", { name: "Territoire choisi" })
    ).toHaveTextContent("Non classé : résidence à répartir");

    const bounds = screen.getByLabelText("Emprise").textContent;
    await userEvent.selectOptions(screen.getByLabelText("Commune"), "Athis");
    expect(screen.getByLabelText("Emprise").textContent).not.toBe(bounds);
    expect(
      screen.queryByRole("group", { name: "Territoire choisi" })
    ).not.toBeInTheDocument();
    expect(
      api.mock.calls.filter(([url]) => String(url).endsWith("/carte"))
    ).toHaveLength(1);
  });

  it("exporte le bilan affiché", async () => {
    const { api } = await render({
      "POST /api/logements/bilan/export": () => new Response("xlsx"),
    });
    await userEvent.selectOptions(
      await screen.findByLabelText("Commune"),
      "Juvisy"
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Exporter en Excel" })
    );
    await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(1));
    expect(vi.mocked(downloadFile).mock.calls[0][0].name).toMatch(
      /^bilan-logements-juvisy-\d{4}-\d\d-\d\d\.xlsx$/
    );
    const call = api.mock.calls.find(([url]) => String(url).endsWith("export"));
    const body = JSON.parse(String(call![1]!.body));
    expect(body).toMatchObject({
      computedAt: balance.computedAt,
      commune: "Juvisy",
      target: null,
      wholeCommune: false,
    });
    expect(
      body.territories.map(({ ranking }: { ranking: string }) => ranking)
    ).toEqual([
      "Très petit",
      "Équilibré",
      "Équilibré",
      "Équilibré",
      "Très grand",
      "À confirmer",
      "Non classé : résidence à répartir",
    ]);
    expect(body.territories).toContainEqual({
      id: "t20",
      ranking: "À confirmer",
      included: true,
      reference: 95,
    });
    expect(body.territories).toContainEqual({
      id: "t5",
      ranking: "Non classé : résidence à répartir",
      included: false,
      reference: null,
    });
    expect(body.statistics).toContainEqual({ label: "Médiane", value: 95 });
  });

  it("dit pourquoi l'export est refusé", async () => {
    await render({
      "POST /api/logements/bilan/export": jsonResponse(
        { error: "Les logements ont changé" },
        409
      ),
    });
    await userEvent.click(
      await screen.findByRole("button", { name: "Exporter en Excel" })
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Les logements ont changé")
    );
  });

  it("se rouvre au retour, et mène à la carte", async () => {
    params = new URLSearchParams();
    const first = await render();
    await userEvent.click(await screen.findByRole("tab", { name: "Bilan" }));
    await userEvent.selectOptions(
      await screen.findByLabelText("Commune"),
      "Athis"
    );
    first.unmount();
    window.history.replaceState(null, "", "/territoires/logements");

    const { rerender, store } = await render();
    expect(await screen.findByLabelText("Commune")).toHaveValue("Athis");
    params = new URLSearchParams("territoire=t1000");
    rerender(
      <Provider store={store}>
        <HousingControlPage />
      </Provider>
    );
    expect(await screen.findByText("Carte indisponible")).toBeInTheDocument();
    params = new URLSearchParams("vue=bilan");
    rerender(
      <Provider store={store}>
        <HousingControlPage />
      </Provider>
    );
    expect(await screen.findByLabelText("Commune")).toHaveValue("");
    await userEvent.click(screen.getByRole("tab", { name: "Liste" }));
    expect(window.location.search).toBe("");
  });

  it("dit quand il n'y a rien à comparer ou que le bilan échoue", async () => {
    const first = await render();
    await userEvent.selectOptions(
      await screen.findByLabelText("Commune"),
      "Athis"
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Type de territoire"),
      "BUILDING"
    );
    expect(screen.getByText("Aucun territoire à comparer")).toBeInTheDocument();
    expect(
      screen.getByText(/Le type ne change pas les chiffres/)
    ).toBeInTheDocument();
    first.unmount();

    await render({
      "GET /api/logements/bilan": jsonResponse({ error: "En panne" }, 500),
    });
    expect(await screen.findByText("Bilan indisponible")).toBeInTheDocument();
  });
});

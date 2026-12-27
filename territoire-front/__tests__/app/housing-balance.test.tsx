import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import userEvent from "@testing-library/user-event";
import HousingControlPage from "@/app/(app)/territoires/logements/page";
import { readHousingReview } from "@/lib/housing-review";
import { TerritoryType } from "@/models/territory-type";
import { jsonResponse, mockApi, renderWithStore } from "../test-utils";
import { housingGroup, housingOverview } from "../mocks/housing";
import {
  communeBalance,
  housingBalance,
  territoryBalance,
} from "../mocks/housing-balance";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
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
    expect(screen.getByText(/Indiquez un objectif/)).toBeInTheDocument();
    const target = screen.getByLabelText("Objectif (logements)");
    fireEvent.change(target, { target: { value: "0" } });
    expect(screen.getByText(/Un nombre entier/)).toBeInTheDocument();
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

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import HousingBuildingPage from "@/app/(app)/territoires/logements/[batiment]/page";
import {
  correctionText,
  HousingGroup,
  HousingGroupDetail,
  HousingHypothesis,
  HousingSourceCode,
  HousingSourceValue,
} from "@/models/housing";
import { jsonResponse, mockApi, renderWithStore } from "../test-utils";
import { readHousingReview, saveHousingReview } from "@/lib/housing-review";
import { housingCorrection, housingGroup } from "../mocks/housing";

const push = vi.fn();
const replace = vi.fn();
const router = { push, replace };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ batiment: "bdnb-bg-1" }),
  usePathname: () => "/territoires/logements/bdnb-bg-1",
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/housing/housing-building-map", () => ({
  default: () => <div data-testid="map" />,
}));
vi.mock("@/components/housing/housing-building-relief", () => ({
  default: () => <div data-testid="relief" />,
}));
const webgl = vi.hoisted(() => vi.fn(() => true));
vi.mock("@/lib/ign-plan", async (original) => ({
  ...(await original<typeof import("@/lib/ign-plan")>()),
  hasWebGL: webgl,
}));

const URL = "/api/logements/batiments/bdnb-bg-1";
const geometry = { type: "MultiPolygon" as const, coordinates: [] };
const near = (id: string, name: string, coveragePercent: number) => ({
  ...housingGroup().territories[0],
  id,
  name,
  coveragePercent,
  geometry,
});

const source = (
  code: HousingSourceCode,
  housingCount: number | null,
  extra: Partial<HousingSourceValue> = {}
): HousingSourceValue => ({
  source: code,
  name: code,
  vintage: "2026",
  loadedAt: "2026-12-27T10:00:00Z",
  housingCount,
  reading: null,
  ...extra,
});

const hypothesis = (
  extra: Partial<HousingHypothesis> = {}
): HousingHypothesis => ({
  origin: "IGN",
  vintage: "2026-12",
  total: 40,
  parts: [{ territoryId: "t1", territoryName: "R-12", housingCount: 40 }],
  outside: 0,
  remainder: 0,
  reliability: "HIGH",
  proposal: true,
  conditions: [
    { condition: "TOTAL", problems: [] },
    { condition: "AGREEMENT", problems: [] },
  ],
  ...extra,
});

const detail = (
  group: Partial<HousingGroup> = {},
  extra: Partial<HousingGroupDetail> = {}
): HousingGroupDetail => ({
  group: housingGroup({
    addresses: ["1 Rue Haute", "2 Rue Haute"],
    housingCount: 40,
    ...group,
  }),
  geometry,
  shapes: {},
  territories: [
    near("t1", "R-12", 60),
    near("t2", "A-01", 40),
    { ...near("t3", "MC01", 0), business: true, distanceMeters: 30 },
    { ...near("t4", "B-04", 0), distanceMeters: 40 },
    { ...near("t5", "B-05", 0), distanceMeters: 50 },
    { ...near("t6", "B-06", 0), distanceMeters: 60 },
  ],
  sources: [
    source("BDNB", 40),
    source("IGN", null, { vintage: null, loadedAt: null }),
  ],
  hypotheses: [],
  breakdown: { constructions: [], addresses: [] },
  history: [],
  ...extra,
});

const territories = {
  type: "FeatureCollection",
  features: [
    { properties: { id: "t1", name: "R-12", city: "Rennes" } },
    { properties: { id: "t3", name: "MC01", city: "Rennes" } },
    { properties: { id: "t6", name: "B-06", city: "Rennes" } },
    { properties: { id: "t9", name: "Z-09", city: "Rennes" } },
  ],
};

const setup = (
  data: HousingGroupDetail,
  routes: Record<string, unknown> = {},
  role: "ADMIN" | "GESTIONNAIRE" | null = "ADMIN"
) => {
  const api = mockApi({
    [`GET ${URL}`]: data,
    "GET /api/territoires/geojson": territories,
    ...routes,
  });
  renderWithStore(<HousingBuildingPage />, role);
  return api;
};
const bodyOf = (api: ReturnType<typeof mockApi>, method: string) =>
  JSON.parse(
    String(api.mock.calls.find(([, init]) => init?.method === method)![1]?.body)
  );
const save = () =>
  screen.getByRole("button", { name: "Enregistrer la correction" });

describe("Fiche d'un bâtiment", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
    push.mockClear();
    replace.mockClear();
    sessionStorage.clear();
  });

  it("répartit les logements en montrant le reste à attribuer", async () => {
    const saved = detail({
      correction: housingCorrection({ remainder: 5 }),
      placement: "DISTRIBUTED",
    });
    const api = setup(detail(), { [`PUT ${URL}/correction`]: saved });

    expect(await screen.findByLabelText("R-12")).toBeInTheDocument();
    expect(screen.getByText("2 Rue Haute")).toBeInTheDocument();
    expect(screen.getByText(/60 % du bâtiment/)).toBeInTheDocument();
    expect(screen.getByText("40 logements")).toBeInTheDocument();
    expect(
      screen.queryByLabelText("MC01"),
      "zone d'activités"
    ).not.toBeInTheDocument();
    // Au-delà des cinq plus proches, un territoire s'ajoute depuis la liste ; pas une zone d'activités
    expect(screen.getByLabelText("B-05")).toBeInTheDocument();
    expect(screen.queryByLabelText("B-06")).not.toBeInTheDocument();
    expect(
      await screen.findByRole("option", { name: "B-06 (Rennes)" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /MC01/ })).toBeNull();
    expect(save()).toBeDisabled();

    fireEvent.change(screen.getByLabelText("R-12"), {
      target: { value: "41" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("1 logement de trop");
    fireEvent.change(screen.getByLabelText("R-12"), {
      target: { value: "1.5" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("entiers positifs");
    fireEvent.change(screen.getByLabelText("R-12"), {
      target: { value: "10" },
    });
    expect(
      screen.getByText("Reste à attribuer : 30 logements")
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Hors de tout territoire"), {
      target: { value: "5" },
    });

    await userEvent.selectOptions(
      await screen.findByLabelText("Ajouter un autre territoire"),
      "Z-09 (Rennes)"
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Attribuer le reste : Z-09" })
    );
    expect(screen.getByLabelText("Z-09")).toHaveValue(25);
    expect(
      screen.getByText("Reste à attribuer : 0 logement")
    ).toBeInTheDocument();

    expect(save(), "motif obligatoire").toBeDisabled();
    await userEvent.type(screen.getByLabelText("Motif"), "Vu sur place");
    await userEvent.click(save());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(bodyOf(api, "PUT")).toEqual({
      expectedId: null,
      kind: "DISTRIBUTION",
      total: 40,
      outside: 5,
      parts: [
        { territoryId: "t1", housingCount: 10 },
        { territoryId: "t9", housingCount: 25 },
      ],
      reason: "Vu sur place",
      origin: null,
    });
    expect(
      screen.getByText(correctionText(saved.group.correction!))
    ).toBeInTheDocument();
  });

  it("corrige un nombre inconnu ou exclut le bâtiment", async () => {
    const api = setup(detail({ housingCount: null }), {
      [`PUT ${URL}/correction`]: jsonResponse(
        { error: "Modifiée par quelqu'un d'autre" },
        409
      ),
    });
    await userEvent.click(
      await screen.findByLabelText(/Corriger seulement le nombre/)
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Indiquez le nombre");
    fireEvent.change(screen.getByLabelText("Logements du bâtiment"), {
      target: { value: "6" },
    });
    await userEvent.type(screen.getByLabelText("Motif"), "Annexe habitée");
    expect(save()).toBeEnabled();

    await userEvent.click(screen.getByLabelText(/Exclure le bâtiment/));
    expect(
      screen.queryByLabelText("Logements du bâtiment")
    ).not.toBeInTheDocument();
    await userEvent.click(save());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Modifiée par quelqu'un d'autre")
    );
    expect(bodyOf(api, "PUT")).toMatchObject({
      kind: "EXCLUSION",
      total: null,
      parts: [],
    });
    expect(screen.getByLabelText("Motif")).toHaveValue("Annexe habitée");
  });

  it("reprend une proposition sans l'enregistrer d'office", async () => {
    const api = setup(
      detail(
        {},
        {
          hypotheses: [
            hypothesis({
              origin: "OUTLINE",
              vintage: null,
              proposal: false,
              conditions: [
                { condition: "TOTAL", problems: [] },
                {
                  condition: "AGREEMENT",
                  problems: [
                    "Une autre source dit autre chose",
                    "Deux",
                    "Trois",
                    "Quatre",
                  ],
                },
              ],
            }),
          ],
        }
      ),
      { [`PUT ${URL}/correction`]: detail() }
    );
    expect(
      await screen.findByText("40 au territoire R-12")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Une autre source dit autre chose")
    ).toBeInTheDocument();
    expect(screen.getByText("Contradiction")).toBeInTheDocument();
    expect(
      screen.getByText(/1 condition non remplie sur 2/)
    ).toBeInTheDocument();
    expect(screen.queryByText("Quatre")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "et 1 autre" }));
    expect(screen.getByText("Quatre")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /Reprendre dans la correction/ })
    );
    expect(screen.getByText(/comme une saisie manuelle/)).toBeInTheDocument();
    expect(screen.getByLabelText("Motif")).toHaveValue(
      "Hypothèse reprise : tracé des territoires"
    );
    expect(screen.getByLabelText("R-12")).toHaveValue(40);
    expect(api.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(
      false
    );
    await userEvent.click(save());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(bodyOf(api, "PUT").origin).toBe("OUTLINE");
  });

  it("compare les sources et détaille constructions et adresses", async () => {
    const parts = [
      { territoryId: "t1", territoryName: "R-12", housingCount: 25 },
    ];
    setup(
      detail(
        {
          insights: ["PROPOSAL"],
          correction: housingCorrection({ outside: 3, remainder: 2 }),
        },
        {
          sources: [
            source("BDNB", 40),
            source("IGN", 38, {
              reading: { total: 38, parts, outside: 0, unassigned: 13 },
            }),
            source("ARCEP", null, {
              reading: { total: null, parts: [], outside: 0, unassigned: 0 },
            }),
            source("ENEDIS", null, { vintage: null }),
          ],
          hypotheses: [hypothesis()],
          breakdown: {
            constructions: [
              {
                id: "c1",
                addresses: ["1 Rue Haute"],
                housingCount: 25,
                height: 12,
                fictiveHeight: false,
                place: "R-12",
                notes: [],
              },
              {
                id: "c2",
                addresses: [],
                housingCount: null,
                height: null,
                fictiveHeight: false,
                place: null,
                notes: ["emprise fictive"],
              },
            ],
            addresses: [
              {
                label: "3 Rue Haute",
                arcep: null,
                enedis: 12,
                place: "Hors territoire",
                notes: [],
                history: [
                  { year: "2025", housingCount: 12 },
                  { year: "2024", housingCount: 11 },
                ],
              },
            ],
          },
        }
      )
    );
    const table = await screen.findByRole("table", {
      name: "Comparaison des sources",
    });
    const row = (name: RegExp) =>
      within(within(table).getByRole("row", { name }))
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(row(/^Total/)).toEqual(["Total", "40", "38", "Inconnu", "–", "40"]);
    expect(row(/^Écart/).slice(1)).toEqual(["–", "−2", "–", "–", "0"]);
    expect(row(/^R-12/).slice(1)).toEqual(["–", "25", "–", "–", "20"]);
    expect(row(/^Hors/).at(-1)).toBe("3");
    expect(row(/^Non situés/).slice(1)).toEqual(["–", "13", "–", "–", "2"]);
    expect(within(table).getByText("Non chargée")).toBeInTheDocument();

    expect(screen.getByText("Détail par construction (2)")).toBeInTheDocument();
    expect(
      screen.getByText("Non situé · Hauteur inconnue · emprise fictive")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Arcep : inconnu · Enedis : 12")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Enedis par année : 2025 : 12, 2024 : 11")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Toutes les conditions sont remplies.")
    ).toBeInTheDocument();
    expect(screen.getByText("Corrigé")).toBeInTheDocument();
    expect(screen.getAllByText("Proposition")).toHaveLength(2);
  });

  it("montre le relief à la demande et le garde pour le bâtiment suivant", async () => {
    webgl.mockReturnValue(true);
    const tall = detail(
      {},
      {
        shapes: { c1: geometry },
        breakdown: {
          constructions: [
            {
              id: "c1",
              addresses: [],
              housingCount: 25,
              height: 12.4,
              fictiveHeight: false,
              place: "R-12",
              notes: [],
            },
          ],
          addresses: [],
        },
      }
    );
    setup(tall);
    const button = await screen.findByRole("button", { name: "Relief" });
    expect(await screen.findByTestId("map")).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText(/au sol · Hauteur : environ 12 m/)).toBeVisible();
    await userEvent.click(button);
    expect(await screen.findByTestId("relief")).toBeInTheDocument();
    expect(screen.queryByTestId("map")).not.toBeInTheDocument();

    cleanup();
    setup(tall);
    expect(await screen.findByTestId("relief")).toBeInTheDocument();

    // Sans 3D ou sans hauteur : la carte à plat, comme avant
    cleanup();
    webgl.mockReturnValue(false);
    setup(tall);
    expect(await screen.findByTestId("map")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Relief" })).toBeNull();
    cleanup();
    webgl.mockReturnValue(true);
    setup(detail());
    expect(await screen.findByTestId("map")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Relief" })).toBeNull();
  });

  it("enregistre une répartition partielle et passe au bâtiment suivant", async () => {
    saveHousingReview({
      category: "shared",
      filter: "HYPOTHESIS",
      search: "",
      ids: ["g0", "bdnb-bg-1", "g/2"],
      last: null,
    });
    const api = setup(
      detail(
        { housingCount: 610, insights: ["HYPOTHESIS"] },
        {
          hypotheses: [
            hypothesis({
              total: 610,
              parts: [
                { territoryId: "t1", territoryName: "R-12", housingCount: 300 },
                { territoryId: "t2", territoryName: "A-01", housingCount: 132 },
              ],
              remainder: 178,
              proposal: false,
              conditions: [
                { condition: "TOTAL", problems: ["432 au lieu de 610"] },
                { condition: "LOCATED", problems: ["Entrée 1", "Entrée 2"] },
              ],
            }),
          ],
        }
      ),
      { [`PUT ${URL}/correction`]: detail() }
    );
    expect(await screen.findByText("2 sur 3")).toBeInTheDocument();
    expect(readHousingReview()?.last).toBe("bdnb-bg-1");
    await userEvent.click(
      screen.getByRole("button", { name: /Reprendre dans la correction/ })
    );
    expect(
      screen.getByText("Attribués : 432 sur 610 logements")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Reste à attribuer : 178 logements")
    ).toBeInTheDocument();
    expect(
      api.mock.calls.some(([, init]) => init?.method === "PUT"),
      "rien avant validation"
    ).toBe(false);

    await userEvent.click(
      screen.getByRole("button", { name: "Enregistrer et passer au suivant" })
    );
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/territoires/logements/g%2F2")
    );
    expect(bodyOf(api, "PUT")).toMatchObject({ total: 610, outside: 0 });
    await userEvent.click(screen.getByRole("button", { name: "Précédent" }));
    expect(replace).toHaveBeenLastCalledWith("/territoires/logements/g0");
  });

  it.each([
    [{ placement: "ASSIGNED" as const }, /Compté en entier/],
    [{ placement: "NEARBY" as const }, /Hors de tout territoire : rien/],
    [{ insights: ["NO_DATA" as const] }, /Aucune donnée complémentaire/],
    [{ insights: ["UNLOCATED" as const] }, /aucun logement ne peut être situé/],
    [{}, /Aucune répartition proposée/],
  ])("dit pourquoi rien n'est proposé (%j)", async (group, message) => {
    setup(detail(group));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Suivant" })).toBeNull();
  });

  it("montre ce qui a changé, confirme ou retire la correction", async () => {
    const api = setup(
      detail(
        {
          correction: housingCorrection({ reviews: ["TOTAL_CHANGED"] }),
        },
        {
          history: [
            housingCorrection({
              id: "c0",
              kind: "EXCLUSION",
              endedAt: "2026-12-27T12:00:00Z",
              endedBy: "b@c.fr",
              endReason: "REPLACED",
              remainder: null,
            }),
          ],
        }
      ),
      {
        [`PUT ${URL}/correction`]: detail({ correction: housingCorrection() }),
        "DELETE /api/logements/corrections/c1": null,
      }
    );
    expect(
      await screen.findByText("Le nombre de logements de la source a changé.")
    ).toBeInTheDocument();
    expect(screen.getByText(/Remplacée par b@c.fr/)).toBeInTheDocument();
    expect(screen.getByLabelText("A-01")).toHaveValue(20);

    await userEvent.click(
      screen.getByRole("button", { name: "Confirmer telle quelle" })
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Confirmer telle quelle" })
      ).not.toBeInTheDocument()
    );
    expect(bodyOf(api, "PUT")).toMatchObject({ expectedId: "c1", total: 40 });

    await userEvent.click(
      screen.getByRole("button", { name: "Retirer la correction" })
    );
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Retirer",
      })
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Correction retirée")
    );
  });

  it("ne reprend pas la part d'un territoire disparu", async () => {
    setup(
      detail({
        correction: housingCorrection({
          reviews: ["TERRITORY_GONE"],
          gone: ["t2"],
          remainder: 20,
        }),
      }),
      {
        "DELETE /api/logements/corrections/c1": jsonResponse(
          { error: "Refusé" },
          409
        ),
      }
    );
    expect(await screen.findByLabelText("A-01")).toHaveValue(null);
    expect(
      screen.queryByRole("button", { name: "Confirmer telle quelle" })
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Retirer la correction" })
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Retirer" })
    );
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Refusé"));
  });

  it("explique un bâtiment introuvable et refuse les autres rôles", async () => {
    setup(detail(), {
      [`GET ${URL}`]: jsonResponse({ error: "Bâtiment introuvable" }, 404),
    });
    expect(await screen.findByText("Bâtiment introuvable")).toBeInTheDocument();
    setup(detail(), {}, "GESTIONNAIRE");
    expect(push).toHaveBeenCalledWith("/territoires");
    setup(detail(), {}, null);
    expect(push).toHaveBeenLastCalledWith("/login");
  });
});

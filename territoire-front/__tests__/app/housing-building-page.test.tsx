import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import HousingBuildingPage from "@/app/(app)/territoires/logements/[batiment]/page";
import {
  correctionText,
  HousingGroup,
  HousingGroupDetail,
} from "@/models/housing";
import { jsonResponse, mockApi, renderWithStore } from "../test-utils";
import { housingCorrection, housingGroup } from "../mocks/housing";

const push = vi.fn();
const router = { push };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ batiment: "bdnb-bg-1" }),
  usePathname: () => "/territoires/logements/bdnb-bg-1",
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/housing/housing-building-map", () => ({
  default: () => <div data-testid="map" />,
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
  territories: [
    near("t1", "R-12", 60),
    near("t2", "A-01", 40),
    { ...near("t3", "MC01", 0), business: true, distanceMeters: 30 },
    { ...near("t4", "B-04", 0), distanceMeters: 40 },
    { ...near("t5", "B-05", 0), distanceMeters: 50 },
    { ...near("t6", "B-06", 0), distanceMeters: 60 },
  ],
  sources: [
    {
      name: "BDNB",
      vintage: "2026-02.b",
      loadedAt: "2026-12-27T10:00:00Z",
      housingCount: 40,
    },
  ],
  hypotheses: [],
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
            {
              origin: "OUTLINE",
              vintage: null,
              total: 40,
              parts: [
                { territoryId: "t1", territoryName: "R-12", housingCount: 40 },
              ],
              outside: 0,
              remainder: 0,
              reliability: "HIGH",
              conflicts: ["Une autre source dit autre chose"],
            },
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
    await userEvent.click(
      screen.getByRole("button", { name: "Reprendre dans la correction" })
    );
    expect(screen.getByLabelText("R-12")).toHaveValue(40);
    expect(api.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(
      false
    );
    await userEvent.click(save());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(bodyOf(api, "PUT").origin).toBe("OUTLINE");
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

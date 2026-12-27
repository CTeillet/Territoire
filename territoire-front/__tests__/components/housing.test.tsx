import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { HousingCard } from "@/components/housing/housing-card";
import { HousingCount } from "@/components/housing/housing-count";
import { canSeePage } from "@/components/navigation-items";
import { HousingSection } from "@/components/parameters/other-parameter/housing-section";
import { housingText, TerritoryHousing } from "@/models/housing";
import { jsonResponse, mockApi, renderWithRole } from "../test-utils";
import {
  housingGroup,
  housingOverview,
  housingSettings,
  noHousing,
  territoryHousing,
} from "../mocks/housing";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.restoreAllMocks();
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
});

describe("Nombre de logements", () => {
  it.each<[string, Partial<TerritoryHousing>]>([
    ["65", {}],
    ["0", { housingCount: 0 }],
    ["≥ 65Partiel", { status: "PARTIAL" }],
    ["Partiel", { status: "PARTIAL", housingCount: 0 }],
    ["≥ 8À répartir", { status: "TO_DISTRIBUTE", housingCount: 8 }],
    ["À répartir", { status: "TO_DISTRIBUTE", housingCount: 0 }],
    ["Inconnu", { status: "UNKNOWN", housingCount: null }],
    ["Non concerné", { status: "EXCLUDED", housingCount: null }],
  ])("affiche « %s »", (text, extra) => {
    const { container } = render(
      <HousingCount housing={territoryHousing(extra)} />
    );
    expect(container.textContent).toBe(text);
  });

  it("s'exporte en texte", () => {
    expect(housingText(territoryHousing({ status: "PARTIAL" }))).toBe(
      "≥ 65 · Partiel"
    );
  });
});

describe("Logements sur la fiche d'un territoire", () => {
  const card = (shape = "a") => <HousingCard territoryId="t1" shape={shape} />;
  const URL = "GET /api/logements/territoires/t1";

  it("explique ce qui manque et réserve le détail aux responsables", async () => {
    mockApi({
      [URL]: housingOverview([
        territoryHousing({
          status: "TO_DISTRIBUTE",
          reliability: "LOW",
          housingCount: 8,
          sharedBuildings: 1,
          sharedHousing: 610,
          overflowBuildings: 2,
          overflowHousing: 7,
          unknownToCheck: 3,
          correctedHousing: 5,
        }),
      ]),
    });
    renderWithRole(card(), "UTILISATEUR");

    expect(await screen.findByText("≥ 8")).toBeInTheDocument();
    expect(screen.getByText("Fiabilité faible")).toBeInTheDocument();
    expect(screen.getByText(/610 logements à répartir/)).toBeInTheDocument();
    expect(
      screen.getByText(/2 bâtiments en partie hors du territoire/)
    ).toBeInTheDocument();
    expect(screen.getByText(/3 bâtiments sans nombre/)).toBeInTheDocument();
    expect(
      screen.getByText(/Dont 5 logements d'après une correction/)
    ).toBeInTheDocument();
    expect(screen.getByText(/BDNB 2026-02.b/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("déplie et replie les bâtiments", async () => {
    mockApi({
      [URL]: housingOverview(),
      [`${URL}/batiments`]: [
        housingGroup({ placement: "ASSIGNED" }),
        housingGroup({
          id: "g2",
          addresses: [],
          housingCount: null,
          landRecord: false,
          fictiveGeometry: true,
          usage: null,
          territories: [
            { ...housingGroup().territories[0], coveragePercent: 0 },
          ],
        }),
        housingGroup({ id: "g3", housingCount: null }),
      ],
    });
    renderWithRole(card(), "ADMIN");

    await userEvent.click(
      await screen.findByRole("button", { name: "Voir les bâtiments" })
    );
    expect(await screen.findByText("Sans adresse")).toBeInTheDocument();
    expect(screen.getByText("Nombre inconnu")).toBeInTheDocument();
    expect(screen.getByText("Nombre non renseigné")).toBeInTheDocument();
    expect(screen.getByText(/moins de 1 %/)).toBeInTheDocument();
    expect(screen.getByText(/emplacement approximatif/)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Masquer les bâtiments" })
    );
    expect(screen.queryByText("Sans adresse")).not.toBeInTheDocument();
  });

  it("signale l'échec du détail", async () => {
    mockApi({
      [URL]: housingOverview(),
      [`${URL}/batiments`]: jsonResponse({ error: "Panne" }, 500),
    });
    renderWithRole(card(), "ADMIN");
    await userEvent.click(
      await screen.findByRole("button", { name: "Voir les bâtiments" })
    );
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it("se recalcule quand la forme du territoire change", async () => {
    const api = mockApi({ [URL]: housingOverview() });
    const { rerender } = render(<div />);
    const { store } = renderWithRole(<div />, "ADMIN");
    const { Provider } = await import("react-redux");
    rerender(<Provider store={store}>{card()}</Provider>);
    await screen.findByText("65");
    rerender(<Provider store={store}>{card("b")}</Provider>);
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
  });

  it.each<[Partial<TerritoryHousing>, RegExp]>([
    [
      { status: "EXCLUDED", housingCount: null, reliability: null },
      /Zone d'activités/,
    ],
    [
      { status: "UNKNOWN", housingCount: null, reliability: null },
      /Aucun nombre/,
    ],
  ])("distingue zone d'activités et inconnu", async (extra, text) => {
    mockApi({ [URL]: housingOverview([territoryHousing(extra)]) });
    renderWithRole(card(), "ADMIN");
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByText(/Fiabilité/)).not.toBeInTheDocument();
  });

  it("n'affiche rien sans données", async () => {
    const api = mockApi({ [URL]: noHousing() });
    renderWithRole(card(), "ADMIN");
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(
      screen.queryByText("Logements (estimation)")
    ).not.toBeInTheDocument();
  });
});

describe("Réglages des logements", () => {
  const settings = housingSettings();

  it("vérifie les bornes puis enregistre", async () => {
    const api = mockApi({
      "GET /api/settings/logements": settings,
      "PUT /api/settings/logements": (init?: RequestInit) =>
        JSON.parse(String(init?.body)),
    });
    renderWithRole(<HousingSection />, "ADMIN");
    const coverage = screen.getByLabelText("Seuil de couverture (%)");
    await waitFor(() => expect(coverage).toHaveValue(95));
    const save = screen.getByRole("button", { name: "Enregistrer" });
    expect(save).toBeDisabled();

    fireEvent.change(coverage, { target: { value: "101" } });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(save).toBeDisabled();

    fireEvent.change(coverage, { target: { value: "90" } });
    fireEvent.change(screen.getByLabelText("Distance de détection (m)"), {
      target: { value: "0" },
    });
    await userEvent.click(screen.getByLabelText("Afficher l'estimation"));
    await userEvent.click(save);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(JSON.parse(String(api.mock.calls.at(-1)![1]?.body))).toEqual({
      enabled: false,
      coveragePercent: 90,
      nearbyMeters: 0,
      verySmallPercent: 50,
      smallPercent: 80,
      largePercent: 120,
      veryLargePercent: 150,
      target: null,
    });
  });

  it("vérifie les seuils des catégories et l'objectif", async () => {
    const api = mockApi({
      "GET /api/settings/logements": settings,
      "PUT /api/settings/logements": (init?: RequestInit) =>
        JSON.parse(String(init?.body)),
    });
    renderWithRole(<HousingSection />, "ADMIN");
    const small = screen.getByLabelText("Petit : moins de (%)");
    await waitFor(() => expect(small).toHaveValue(80));
    const save = screen.getByRole("button", { name: "Enregistrer" });

    fireEvent.change(small, { target: { value: "50" } });
    expect(screen.getByRole("alert")).toHaveTextContent("croissants");
    expect(save).toBeDisabled();
    fireEvent.change(small, { target: { value: "75" } });

    const target = screen.getByLabelText(/Objectif de logements/);
    fireEvent.change(target, { target: { value: "0" } });
    expect(screen.getByRole("alert")).toHaveTextContent("L'objectif va de 1");
    expect(save).toBeDisabled();
    fireEvent.change(target, { target: { value: "80" } });

    await userEvent.click(save);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(JSON.parse(String(api.mock.calls.at(-1)![1]?.body))).toMatchObject({
      smallPercent: 75,
      target: 80,
    });
  });

  it("signale les échecs", async () => {
    mockApi({
      "GET /api/settings/logements": settings,
      "PUT /api/settings/logements": jsonResponse({ error: "Refusé" }, 400),
    });
    renderWithRole(<HousingSection />, "ADMIN");
    const nearby = screen.getByLabelText("Distance de détection (m)");
    await waitFor(() => expect(nearby).toHaveValue(25));
    fireEvent.change(nearby, { target: { value: "50" } });
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Refusé"));
  });
});

it("réserve le contrôle des logements aux administrateurs et superviseurs", () => {
  expect(canSeePage("/territoires/logements", "SUPERVISEUR")).toBe(true);
  expect(canSeePage("/territoires/logements", "GESTIONNAIRE")).toBe(false);
  expect(canSeePage("/territoires/logements", null)).toBe(false);
  expect(canSeePage("/territoires", null)).toBe(true);
});

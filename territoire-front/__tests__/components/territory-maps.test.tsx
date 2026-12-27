import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TerritoryMap from "@/components/territory/territory-map";
import TerritoryIdMap from "@/components/territory/id/territory-id-map";
import { layers } from "../mocks/leaflet-dynamic";
import {
  jsonResponse,
  mockApi,
  renderWithStore,
  TEST_CITY,
} from "../test-utils";
import { Territory, TerritoryCollection } from "@/models/territory";
import { toast } from "sonner";
import { territoryHousing } from "../mocks/housing";
import { HousingPreview } from "@/models/housing";

vi.mock("next/dynamic", () => import("../mocks/leaflet-dynamic"));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/ui/sidebar", () => ({
  useSidebar: () => ({ state: "expanded" }),
}));
vi.mock("@/components/territory/map-updater", () => ({ default: () => null }));
vi.mock("@/components/territory/map-fit-bounds", () => ({
  default: ({ selectionKey }: { selectionKey: string }) => (
    <div data-testid="fit-bounds" data-selection={selectionKey} />
  ),
}));
vi.mock("@/components/territory/id/geoman-controls", () => ({
  GeomanControl: () => <div data-testid="outils" />,
}));

// Carte d'édition : react-leaflet simulé (la carte appelle whenReady avec une carte factice)
const fakeMap = {
  handlers: {} as Record<string, (e: unknown) => void>,
  on: vi.fn(),
  fitBounds: vi.fn(),
};
fakeMap.on.mockImplementation(
  (event: string, handler: (e: unknown) => void) => {
    fakeMap.handlers[event] = handler;
  }
);
vi.mock("react-leaflet", async () => {
  const { fakeLayer } = await import("../mocks/leaflet-dynamic");
  const React = await import("react");
  const Overlay = ({
    children,
    name,
  }: {
    children: React.ReactNode;
    name: string;
  }) => <div data-overlay={name}>{children}</div>;
  const LayersControl = Object.assign(
    ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    {
      Overlay,
    }
  );
  return {
    MapContainer: ({
      children,
      whenReady,
    }: {
      children: React.ReactNode;
      whenReady: (e: unknown) => void;
    }) => {
      React.useEffect(() => whenReady({ target: fakeMap }), [whenReady]);
      return <div data-testid="edit-map">{children}</div>;
    },
    TileLayer: () => null,
    useMap: () => fakeMap,
    Pane: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    LayerGroup: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    LayersControl,
    GeoJSON: ({
      data,
      style,
      onEachFeature,
    }: {
      data: { features: unknown[] };
      style?: unknown;
      onEachFeature?: (f: unknown, l: unknown) => void;
    }) => {
      data.features.forEach((feature) => onEachFeature?.(feature, fakeLayer()));
      const styles =
        typeof style === "function"
          ? data.features.map((f) => (style as (f: unknown) => unknown)(f))
          : style;
      return (
        <div data-testid="geojson" data-styles={JSON.stringify(styles ?? null)}>
          {data.features.length}
        </div>
      );
    },
  };
});

const polygon = (offset = 0) => ({
  type: "Polygon",
  coordinates: [
    [
      [-1.68 + offset, 48.11],
      [-1.66 + offset, 48.11],
      [-1.66 + offset, 48.13],
      [-1.68 + offset, 48.11],
    ],
  ],
});

describe("Carte des territoires", () => {
  const collection: TerritoryCollection = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: polygon() as never,
        properties: { id: "t1", name: "R-12", status: "LATE" } as never,
      },
      {
        type: "Feature",
        geometry: {
          type: "MultiPolygon",
          coordinates: [polygon(0.01).coordinates],
        } as never,
        properties: {
          id: "t2",
          name: "R-13",
          status: "AVAILABLE",
          territoryMapId: "t2",
        } as never,
      },
      {
        type: "Feature",
        geometry: null as never,
        properties: {
          id: "t3",
          name: "Sans forme",
          status: "PENDING",
        } as never,
      },
    ],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    layers.length = 0;
  });

  it("colore chaque territoire selon son statut et centre la carte", () => {
    renderWithStore(<TerritoryMap geoJsonData={collection} />);

    const leaflet = screen.getAllByTestId("leaflet");
    const styles = JSON.parse(leaflet.at(-1)!.getAttribute("data-styles")!);
    expect(styles.map((s: { fillColor: string }) => s.fillColor)).toEqual([
      "#ec4899",
      "#9333ea",
      "#0ea5e9",
    ]);
    const [lat, lng] = JSON.parse(leaflet[0].getAttribute("data-center")!);
    expect(lat).toBeGreaterThan(48.1);
    expect(lng).toBeLessThan(-1.6);
  });

  it("centre la carte par défaut sans géométrie", () => {
    renderWithStore(
      <TerritoryMap geoJsonData={{ type: "FeatureCollection", features: [] }} />
    );

    expect(
      JSON.parse(
        screen.getAllByTestId("leaflet")[0].getAttribute("data-center")!
      )
    ).toEqual([48.695874, 2.367055]);
  });

  it("construit un popup sûr pour chaque territoire et y insère les actions à l'ouverture", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockApi({ "GET /api/personnes": [] });
    renderWithStore(<TerritoryMap geoJsonData={collection} />);

    const layer = layers[0];
    expect((layer.popup as HTMLElement).querySelector("h2")?.textContent).toBe(
      "R-12"
    );
    document.body.appendChild(layer.popup as HTMLElement);
    const popup = { update: vi.fn() };
    await act(async () => layer.handlers.popupopen({ popup }));
    act(() => vi.advanceTimersByTime(150));

    expect(popup.update).toHaveBeenCalled();
    const menu = await screen.findByRole("button", { name: "Plus d'actions" });
    vi.useRealTimers();
    await userEvent.click(menu);
    expect(
      await screen.findByRole("menuitem", { name: "Voir les détails" })
    ).toHaveAttribute("href", "/territoires/t1");
  });

  it("ne se recadre sur ses territoires que si on le lui demande (résultat d'une recherche)", () => {
    const { unmount } = renderWithStore(
      <TerritoryMap geoJsonData={collection} />
    );
    expect(screen.queryByTestId("fit-bounds")).not.toBeInTheDocument();
    unmount();

    renderWithStore(<TerritoryMap geoJsonData={collection} fitToData />);
    expect(screen.getByTestId("fit-bounds")).toHaveAttribute(
      "data-selection",
      collection.features.map((f) => f.properties.id).join(",")
    );
  });

  it("agrandit et réduit la carte", async () => {
    renderWithStore(<TerritoryMap geoJsonData={collection} />);

    await userEvent.click(screen.getByTitle("Agrandir la carte"));
    await userEvent.click(screen.getByTitle("Réduire la carte"));

    expect(screen.getByTitle("Agrandir la carte")).toBeInTheDocument();
  });
});

describe("Carte d'édition d'un territoire", () => {
  const hull = {
    type: "Feature",
    properties: { type: "CONCAVE_HULL", id: null },
    geometry: { type: "MultiPolygon", coordinates: [polygon().coordinates] },
  };
  const block = (id: string) => ({
    type: "Feature",
    properties: { type: "BLOCK", id },
    geometry: polygon(),
  });
  const territory = (features: unknown[]): Territory =>
    ({
      id: "t1",
      name: "R-12",
      city: TEST_CITY,
      geojson: JSON.stringify({ type: "FeatureCollection", features }),
    }) as Territory;
  const allTerritories = (
    ...territories: { id: string; name: string; status?: string }[]
  ): TerritoryCollection => ({
    type: "FeatureCollection",
    features: territories.map((properties, i) => ({
      type: "Feature",
      geometry: polygon(0.02 * i) as never,
      properties: properties as Territory,
    })),
  });
  const otherTerritoriesOverlay = () =>
    document.querySelector<HTMLElement>('[data-overlay="Autres territoires"]')!;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    // Routes non simulées (404) : pas d'autres territoires, seuls le contour et les pâtés sont dessinés
    mockApi({});
    fakeMap.handlers = {};
    fakeMap.fitBounds.mockClear();
    layers.length = 0;
  });

  it("affiche les autres territoires déjà chargés, avec leur nom au survol", async () => {
    const api = mockApi({});
    renderWithStore(
      <TerritoryIdMap territory={territory([hull])} city={TEST_CITY} />,
      "ADMIN",
      {
        territories: {
          territoriesGeojson: allTerritories(
            { id: "t1", name: "R-12" },
            { id: "t2", name: "<b>R-13</b>" }
          ),
        },
      }
    );

    // Le territoire affiché n'est pas redessiné parmi les autres
    expect(
      within(otherTerritoriesOverlay()).getByTestId("geojson")
    ).toHaveTextContent("1");
    const tooltip = layers.at(-1)!.tooltip as HTMLElement;
    expect(tooltip.textContent).toBe("<b>R-13</b>");
    expect(tooltip.querySelector("b")).toBeNull();
    expect(api).not.toHaveBeenCalledWith("/api/territoires/geojson");
  });

  it("charge les autres territoires s'ils ne le sont pas encore", async () => {
    const api = mockApi({
      "GET /api/territoires/geojson": allTerritories(
        { id: "t2", name: "R-13" },
        { id: "t3", name: "R-14" }
      ),
    });
    renderWithStore(
      <TerritoryIdMap territory={territory([hull])} city={TEST_CITY} />
    );

    expect(within(otherTerritoriesOverlay()).queryByTestId("geojson")).toBe(
      null
    );
    await waitFor(() =>
      expect(
        within(otherTerritoriesOverlay()).getByTestId("geojson")
      ).toHaveTextContent("2")
    );
    expect(api).toHaveBeenCalledWith("/api/territoires/geojson");
  });

  it("colore les autres territoires en gris, quel que soit leur statut", () => {
    renderWithStore(
      <TerritoryIdMap territory={territory([hull])} city={TEST_CITY} />,
      "ADMIN",
      {
        territories: {
          territoriesGeojson: allTerritories(
            { id: "t2", name: "R-13", status: "AVAILABLE" },
            { id: "t3", name: "R-14", status: "LATE" }
          ),
        },
      }
    );

    const styles = JSON.parse(
      within(otherTerritoriesOverlay())
        .getByTestId("geojson")
        .getAttribute("data-styles")!
    );
    // Un style unique (pas de fonction par territoire) : même gris pour tous
    expect(styles).toEqual({
      color: "#4b5563",
      weight: 2,
      dashArray: "6 4",
      fillColor: "#6b7280",
      fillOpacity: 0.3,
    });
  });

  it("affiche le contour et les pâtés, et cadre la carte sur le contour", async () => {
    renderWithStore(
      <TerritoryIdMap
        territory={territory([hull, block("b1"), block("b2")])}
        city={TEST_CITY}
      />
    );

    await waitFor(() =>
      expect(
        screen.getAllByTestId("geojson").map((g) => g.textContent)
      ).toEqual(["1", "2"])
    );
    expect(fakeMap.fitBounds).toHaveBeenCalledWith([
      [48.11, -1.68],
      [48.13, -1.66],
    ]);
  });

  it("se cadre sur le centre de la ville sans contour", async () => {
    renderWithStore(
      <TerritoryIdMap territory={territory([])} city={TEST_CITY} />
    );

    await waitFor(() =>
      expect(fakeMap.fitBounds).toHaveBeenCalledWith([
        [48.11, -1.67],
        [48.11, -1.67],
      ])
    );
  });

  const PREVIEW = "POST /api/logements/territoires/t1/apercu";
  const previewOf = (extra: Partial<HousingPreview> = {}): HousingPreview => ({
    before: territoryHousing({ housingCount: 120 }),
    after: territoryHousing({ housingCount: 185 }),
    city: "Rennes",
    cityMedian: 150,
    cityTerritories: 12,
    neighbours: [{ id: "t2", name: "314", before: 80, after: 15 }],
    buildings: (
      [
        ["COUNTED", []],
        ["TO_DISTRIBUTE", ["314", "R-9"]],
        ["OVERFLOW", []],
        ["UNKNOWN", []],
        ["ZERO", []],
        [null, []],
      ] as const
    ).map(([after, sharedWith], index) => ({
      id: `g${index}`,
      housingCount: 5,
      before: null,
      after,
      sharedWith: [...sharedWith],
      geometry: { type: "MultiPolygon", coordinates: [] },
    })),
    ...extra,
  });
  const POINTS = [
    [48.1, -1.6],
    [48.2, -1.7],
    [48.2, -1.6],
  ];
  /** Couche dessinée : ses points, ses gestionnaires et sa modification par Geoman. */
  const drawnLayer = (points: number[][], closed = true) => {
    const latLngs = () => points.map(([lat, lng]) => ({ lat, lng }));
    const handlers: Record<string, () => void> = {};
    return {
      points,
      handlers,
      getLatLngs: () => (closed ? [latLngs()] : latLngs()),
      on: (event: string, handler: () => void) => {
        handlers[event] = handler;
      },
      pm: { enable: vi.fn() },
      remove: vi.fn(),
    };
  };
  const openMap = async (
    features: unknown[] = [],
    role: Parameters<typeof renderWithStore>[1] = "ADMIN"
  ) => {
    renderWithStore(
      <TerritoryIdMap territory={territory(features)} city={TEST_CITY} />,
      role
    );
    await waitFor(() => expect(fakeMap.handlers["pm:create"]).toBeDefined());
  };
  /** Comme Geoman : le pâté créé d'abord, la fin du dessin ensuite. */
  const draw = async (layer: unknown) =>
    act(async () => {
      fakeMap.handlers["pm:drawstart"]({ workingLayer: drawnLayer([], false) });
      fakeMap.handlers["pm:create"]({ layer });
      fakeMap.handlers["pm:drawend"]({});
    });
  const callsOf = (api: ReturnType<typeof mockApi>, url: string) =>
    api.mock.calls.filter(([target]) => target === url);
  const PREVIEW_URL = PREVIEW.split(" ")[1];
  const BLOCK_URL = "/api/territoires/t1/pate";

  it("montre l'effet d'un pâté, puis l'enregistre après confirmation seulement", async () => {
    const api = mockApi({
      [PREVIEW]: previewOf(),
      [`POST ${BLOCK_URL}`]: {},
      "GET /api/territoires/t1": { id: "t1" },
    });
    await openMap();
    expect(screen.getByTestId("outils")).toBeInTheDocument();
    const layer = drawnLayer(POINTS);
    await draw(layer);

    expect(layer.pm.enable).toHaveBeenCalled();
    expect(screen.queryByTestId("outils"), "un pâté à la fois").toBeNull();
    const panel = within(
      await screen.findByRole("region", { name: "Aperçu du pâté" })
    );
    expect(await panel.findByText("185")).toBeInTheDocument();
    expect(panel.getByText("(+65)")).toBeInTheDocument();
    expect(
      panel.getByText("1 bâtiment à répartir avec 314, R-9, non compté")
    ).toBeInTheDocument();
    expect(panel.getByText(/en partie hors du territoire/)).toBeInTheDocument();
    expect(panel.getByText(/sans nombre de logements/)).toBeInTheDocument();
    expect(panel.getByText(/désormais/)).toBeInTheDocument();
    expect(panel.getByText("Territoire 314 : 80 → 15")).toBeInTheDocument();
    expect(
      panel.getByText(/Médiane à Rennes : 150 logements \(12 territoires/)
    ).toBeInTheDocument();
    // Tous les bâtiments changés, sauf celui qui n'a aucun logement
    expect(
      screen.getAllByTestId("geojson").at(-1),
      "bâtiments colorés"
    ).toHaveTextContent("5");
    expect(callsOf(api, BLOCK_URL)).toHaveLength(0);

    // Un point déplacé : nouvel aperçu, et c'est ce tracé qui est enregistré
    layer.points[0] = [48.15, -1.65];
    act(() => layer.handlers["pm:edit"]());
    await waitFor(() => expect(callsOf(api, PREVIEW_URL)).toHaveLength(2));
    await userEvent.click(
      screen.getByRole("button", { name: "Enregistrer le pâté" })
    );
    const [post] = callsOf(api, BLOCK_URL);
    expect(JSON.parse(String(post[1]?.body))).toEqual({
      coordinates: [
        [
          [-1.65, 48.15],
          [-1.7, 48.2],
          [-1.6, 48.2],
        ],
      ],
    });
    expect(layer.remove).toHaveBeenCalled();
    expect(api).toHaveBeenCalledWith("/api/territoires/t1");
    expect(screen.queryByRole("region", { name: "Aperçu du pâté" })).toBeNull();
  });

  it("estime pendant le tracé, en ignorant les réponses tardives", async () => {
    const answers: ((value: Response) => void)[] = [];
    const signals: AbortSignal[] = [];
    const api = mockApi({});
    api.mockImplementation((url, init) => {
      if (url !== PREVIEW_URL) return Promise.resolve(jsonResponse({}, 404));
      signals.push(init!.signal!);
      return new Promise((resolve) => answers.push(resolve));
    });
    await openMap();
    const line = drawnLayer(POINTS.slice(0, 2), false);
    act(() => fakeMap.handlers["pm:drawstart"]({ workingLayer: line }));
    act(() => line.handlers["pm:vertexadded"]());
    expect(screen.queryByRole("region")).toBeNull();

    line.points.push(POINTS[2]);
    act(() => line.handlers["pm:vertexadded"]());
    await waitFor(() => expect(answers).toHaveLength(1));
    line.points.push([48.05, -1.6]);
    act(() => line.handlers["pm:vertexadded"]());
    await waitFor(() => expect(answers).toHaveLength(2));
    expect(signals[0].aborted).toBe(true);

    await act(async () =>
      answers[1](
        jsonResponse(
          previewOf({ after: territoryHousing({ housingCount: 90 }) })
        )
      )
    );
    await act(async () => answers[0](jsonResponse(previewOf())));
    expect(screen.getByText("90")).toBeInTheDocument();
    expect(screen.getByText("(−30)")).toBeInTheDocument();
    expect(screen.queryByText("185")).toBeNull();
    // Rien à confirmer tant que le tracé est ouvert
    expect(screen.queryByRole("button", { name: /Enregistrer/ })).toBeNull();

    act(() => fakeMap.handlers["pm:drawend"]({}));
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("n'invente pas de zéro et signale une zone d'activités", async () => {
    mockApi({
      [PREVIEW]: previewOf({
        after: territoryHousing({ status: "UNKNOWN", housingCount: null }),
        neighbours: [{ id: "t2", name: "314", before: 8, after: null }],
        cityMedian: null,
        buildings: [],
      }),
    });
    await openMap();
    await draw(drawnLayer(POINTS));
    expect(await screen.findByText(/Rien ne change/)).toBeInTheDocument();
    expect(screen.queryByText("→")).toBeNull();
    expect(screen.queryByText(/\(\+/)).toBeNull();
    expect(
      screen.getByText("Territoire 314 : 8 → inconnu")
    ).toBeInTheDocument();
    expect(screen.queryByText(/Médiane/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));

    mockApi({
      [PREVIEW]: previewOf({
        after: territoryHousing({ status: "EXCLUDED", housingCount: null }),
      }),
    });
    await draw(drawnLayer(POINTS));
    expect(await screen.findByText(/hors de l'estimation/)).toBeInTheDocument();
  });

  it("laisse dessiner sans données de logements, ou si l'aperçu échoue", async () => {
    const save = {
      [`POST ${BLOCK_URL}`]: jsonResponse({ error: "Polygone invalide" }, 400),
    };
    mockApi({ ...save, [PREVIEW]: new Response(null, { status: 204 }) });
    await openMap();
    const layer = drawnLayer(POINTS);
    await draw(layer);
    await waitFor(() => expect(screen.queryByText(/Calcul/)).toBeNull());
    await userEvent.click(
      screen.getByRole("button", { name: "Enregistrer le pâté" })
    );
    // Refusé : le tracé reste, pour être corrigé
    expect(toast.error).toHaveBeenCalledWith("Polygone invalide");
    expect(layer.remove).not.toHaveBeenCalled();

    const failing = mockApi({
      [PREVIEW]: jsonResponse({ error: "Pâté trop grand" }, 400),
    });
    layer.points[0] = [48.11, -1.65];
    act(() => layer.handlers["pm:edit"]());
    expect(await screen.findByText("Pâté trop grand")).toBeInTheDocument();

    failing.mockRejectedValue(new TypeError("réseau"));
    await userEvent.click(
      screen.getByRole("button", { name: "Enregistrer le pâté" })
    );
    expect(toast.error).toHaveBeenCalledWith("Serveur injoignable, réessayez");
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(layer.remove).toHaveBeenCalled();
    expect(screen.getByTestId("outils")).toBeInTheDocument();
  });

  it("ignore une forme sans points", async () => {
    await openMap();
    await act(async () => fakeMap.handlers["pm:create"]({ layer: {} }));
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("montre l'effet d'une suppression avant de la confirmer", async () => {
    const api = mockApi({
      [PREVIEW]: previewOf({ after: territoryHousing({ housingCount: 60 }) }),
      [`DELETE ${BLOCK_URL}/b1`]: jsonResponse({ error: "Introuvable" }, 404),
    });
    await openMap([block("b1")]);
    const layer = layers.at(-1)!;

    // Pendant un dessin, un clic sur un pâté pose un point
    const line = drawnLayer([], false);
    act(() => fakeMap.handlers["pm:drawstart"]({ workingLayer: line }));
    act(() => layer.handlers.click({}));
    expect(screen.queryByText("Supprimer ce pâté ?")).toBeNull();
    act(() => fakeMap.handlers["pm:drawend"]({}));

    act(() => layer.handlers.click({}));
    expect(await screen.findByText("(−60)")).toBeInTheDocument();
    expect(JSON.parse(String(callsOf(api, PREVIEW_URL)[0][1]?.body))).toEqual({
      removedBlockId: "b1",
    });
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(layer.setStyle).toHaveBeenLastCalledWith({ color: "blue" });

    act(() => layer.handlers.click({}));
    const confirm = () =>
      userEvent.click(
        screen.getByRole("button", { name: "Supprimer le pâté" })
      );
    await confirm();
    expect(toast.error).toHaveBeenCalledWith("Introuvable");
    expect(layer.remove).not.toHaveBeenCalled();

    const next = mockApi({
      [`DELETE ${BLOCK_URL}/b1`]: {},
      "GET /api/territoires/t1": { id: "t1" },
    });
    await confirm();
    expect(next).toHaveBeenCalledWith(`${BLOCK_URL}/b1`, { method: "DELETE" });
    expect(layer.remove).toHaveBeenCalled();
  });

  it("ne propose ni dessin ni suppression aux autres rôles", async () => {
    await openMap([block("b1")], "GESTIONNAIRE");
    expect(screen.queryByTestId("outils")).toBeNull();
    expect(layers.at(-1)?.handlers.click).toBeUndefined();
  });

  it("signale un GeoJSON illisible et affiche la carte sans pâtés", () => {
    expect(() =>
      renderWithStore(
        <TerritoryIdMap
          territory={{ ...territory([]), geojson: "pas du json" }}
          city={TEST_CITY}
        />
      )
    ).not.toThrow();
    expect(console.error).toHaveBeenCalledWith(
      "❌ Erreur lors de la conversion de `geojson` :",
      expect.any(SyntaxError)
    );
  });
});

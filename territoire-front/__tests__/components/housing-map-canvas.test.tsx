import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import HousingMapCanvas from "@/components/housing/map/housing-map-canvas";
import { loadIgnStyle } from "@/lib/ign-plan";
import { HOUSING_MAP_CATEGORIES } from "@/models/housing-map";
import { authFetch } from "@/utils/auth-fetch";
import { mapData } from "../mocks/housing-map";

vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));
vi.mock("@/utils/auth-fetch", () => ({ authFetch: vi.fn() }));
vi.mock("@/lib/ign-plan", async (original) => ({
  ...(await original<typeof import("@/lib/ign-plan")>()),
  loadIgnStyle: vi.fn(),
}));

type Handler = (event: unknown) => void;
type Protocol = (
  request: { url: string },
  controller: AbortController
) => Promise<{ data: ArrayBuffer }>;

/** Carte sans WebGL : elle retient ce qu'on lui demande. */
const maps = vi.hoisted(() => [] as FakeMap[]);
const protocols = vi.hoisted(() => new Map<string, unknown>());
interface FakeMap {
  handlers: Record<string, Handler>;
  under: { layers: string[]; properties: Record<string, unknown> }[];
  zoom: number;
  fitBounds: ReturnType<typeof vi.fn>;
  setFilter: ReturnType<typeof vi.fn>;
  setLayoutProperty: ReturnType<typeof vi.fn>;
  setPaintProperty: ReturnType<typeof vi.fn>;
  source: {
    setTiles: ReturnType<typeof vi.fn>;
    setData: ReturnType<typeof vi.fn>;
  };
  options: Record<string, unknown>;
  addImage: ReturnType<typeof vi.fn>;
  dragRotate: Record<"enable" | "disable", ReturnType<typeof vi.fn>>;
  easeTo: ReturnType<typeof vi.fn>;
  removeControl: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}

vi.mock("@/lib/maplibre", () => {
  class Map implements FakeMap {
    handlers: Record<string, Handler> = {};
    under: FakeMap["under"] = [];
    zoom = 12;
    canvas = document.createElement("canvas");
    touchZoomRotate = { disableRotation: vi.fn(), enableRotation: vi.fn() };
    keyboard = { disableRotation: vi.fn(), enableRotation: vi.fn() };
    dragRotate = { enable: vi.fn(), disable: vi.fn() };
    touchPitch = { enable: vi.fn(), disable: vi.fn() };
    addControl = vi.fn();
    removeControl = vi.fn();
    easeTo = vi.fn();
    setSourceTileLodParams = vi.fn();
    pitch = 0;
    getPitch = () => this.pitch;
    getBearing = () => 0;
    fitBounds = vi.fn();
    setFilter = vi.fn();
    setLayoutProperty = vi.fn();
    setPaintProperty = vi.fn();
    source = { setTiles: vi.fn(), setData: vi.fn() };
    getSource = () => this.source;
    getCenter = () => ({ lng: 2.4, lat: 48.7 });
    addImage = vi.fn();
    remove = vi.fn();
    constructor(
      public options: { container: HTMLElement } & Record<string, unknown>
    ) {
      maps.push(this);
    }
    on(type: string, layer: string | Handler, handler?: Handler) {
      this.handlers[handler ? `${type}:${layer}` : type] = (handler ??
        layer) as Handler;
    }
    hasImage = () => false;
    getLayer = () => ({});
    getZoom = () => this.zoom;
    getCanvas = () => this.canvas;
    getContainer = () => this.options.container;
    queryRenderedFeatures = (_: unknown, { layers }: { layers: string[] }) =>
      this.under.filter((item) =>
        item.layers.some((id) => layers.includes(id))
      );
  }
  class Control {}
  return {
    default: {
      Map,
      NavigationControl: Control,
      ScaleControl: Control,
      addProtocol: (name: string, load: unknown) => protocols.set(name, load),
    },
  };
});

const props = {
  data: mapData(),
  themes: [],
  background: "PLAN" as const,
  layers: ["OUTLINES", "BUILDINGS", "BLOCKS", "NAMES"] as const,
  categories: Object.keys(
    HOUSING_MAP_CATEGORIES
  ) as (keyof typeof HOUSING_MAP_CATEGORIES)[],
  filter: "ALL" as const,
  pendingOnly: false,
  relief: false,
  territory: null,
  camera: null,
  selectedId: null,
  focus: null,
  onSelect: vi.fn(),
  onTerritory: vi.fn(),
  onCamera: vi.fn(),
  onPlanError: vi.fn(),
};

async function open(
  extra: Partial<Parameters<typeof HousingMapCanvas>[0]> = {}
) {
  const view = render(<HousingMapCanvas {...props} {...extra} />);
  await waitFor(() => expect(maps).toHaveLength(1));
  const map = maps[0];
  map.handlers.load({});
  await waitFor(() => expect(map.setFilter).toHaveBeenCalled());
  return { map, ...view };
}

describe("Dessin de la carte des bâtiments", () => {
  beforeEach(() => {
    maps.length = 0;
    vi.clearAllMocks();
    vi.mocked(loadIgnStyle).mockResolvedValue({
      version: 8,
      sources: {},
      layers: [],
    });
  });

  it("donne le bâtiment touché, ou le territoire en vue large", async () => {
    const { map } = await open();
    map.under = [
      { layers: ["territoires-fond"], properties: { id: "t1" } },
      {
        layers: ["batiments-fond"],
        properties: { id: "b1", category: "UNKNOWN" },
      },
    ];
    map.handlers.click({ point: {} });
    expect(props.onSelect).toHaveBeenLastCalledWith({
      id: "b1",
      category: "UNKNOWN",
      reliability: null,
    });
    expect(props.onTerritory).not.toHaveBeenCalled();

    map.under.pop();
    map.handlers.click({ point: {} });
    expect(props.onSelect).toHaveBeenLastCalledWith(null);
    expect(props.onTerritory).toHaveBeenCalledTimes(1);

    // De près, toucher à côté d'un bâtiment ne déplace pas la carte
    map.zoom = 16;
    map.handlers.click({ point: {} });
    expect(props.onTerritory).toHaveBeenCalledTimes(1);
  });

  it("suit la légende, le fond, le bâtiment choisi et le cadrage sans se recréer", async () => {
    const { map, rerender, unmount } = await open();
    rerender(
      <HousingMapCanvas
        {...props}
        background="PHOTOS"
        layers={["OUTLINES"]}
        categories={["COUNTED"]}
        selectedId="b1"
        focus={{ bounds: [1, 2, 3, 4] }}
      />
    );
    expect(map.setLayoutProperty).toHaveBeenCalledWith(
      "photos-ign",
      "visibility",
      "visible"
    );
    expect(map.setLayoutProperty).toHaveBeenCalledWith(
      "pates-trait",
      "visibility",
      "none"
    );
    expect(JSON.stringify(map.setFilter.mock.calls)).toContain(
      '["literal",["COUNTED"]]'
    );
    expect(map.setFilter).toHaveBeenLastCalledWith("batiment-choisi", [
      "==",
      ["get", "id"],
      "b1",
    ]);
    expect(map.fitBounds).toHaveBeenCalledWith(
      [1, 2, 3, 4],
      expect.objectContaining({ maxZoom: 18 })
    );
    expect(maps).toHaveLength(1);
    unmount();
    expect(map.remove).toHaveBeenCalled();
  });

  it("se rouvre où elle était, sauf si l'on vient voir autre chose", async () => {
    const camera = { center: [2.4, 48.7] as [number, number], zoom: 16 };
    const first = await open({ camera });
    expect(first.map.options).toMatchObject(camera);
    expect(first.map.fitBounds).not.toHaveBeenCalled();
    first.map.handlers.moveend({});
    expect(props.onCamera).toHaveBeenCalledWith({
      ...camera,
      zoom: 12,
      pitch: 0,
      bearing: 0,
    });
    first.unmount();
    maps.length = 0;

    const { map } = await open({ camera, focus: { bounds: [1, 2, 3, 4] } });
    expect(map.options).toMatchObject({ bounds: [1, 2, 3, 4] });
    expect(map.options).not.toHaveProperty("zoom");
  });

  it("redemande les tuiles dès que l'estimation change, sans se recréer", async () => {
    const { map, rerender } = await open();
    expect(map.source.setTiles).not.toHaveBeenCalled();
    rerender(<HousingMapCanvas {...props} data={mapData({ version: "v2" })} />);
    expect(map.source.setTiles).toHaveBeenCalledWith([
      "logements://{z}/{x}/{y}?version=v2",
    ]);
    expect(maps).toHaveLength(1);
  });

  it("met en avant un territoire et les bâtiments à traiter", async () => {
    const { map, rerender } = await open();
    const [territory] = props.data.territories;
    map.source.setData.mockClear();
    rerender(<HousingMapCanvas {...props} pendingOnly territory={territory} />);
    expect(map.setPaintProperty).toHaveBeenCalledWith(
      "territoires-trait",
      "line-opacity",
      ["case", ["==", ["get", "id"], "t1"], 1, 0.35]
    );
    expect(map.source.setData.mock.lastCall![0].features).toHaveLength(1);
    rerender(<HousingMapCanvas {...props} />);
    expect(map.source.setData.mock.lastCall![0].features).toEqual([]);
  });

  it("charge les tuiles avec le jeton et signale un refus", async () => {
    await open();
    const load = protocols.get("logements") as Protocol;
    const controller = new AbortController();
    vi.mocked(authFetch).mockResolvedValueOnce(new Response("tuile"));
    const { data } = await load(
      { url: "logements://14/1/2?version=v1" },
      controller
    );
    expect(data.byteLength).toBe(5);
    expect(authFetch).toHaveBeenCalledWith(
      "/api/logements/carte/tuiles/14/1/2?version=v1",
      { signal: controller.signal }
    );
    vi.mocked(authFetch).mockResolvedValueOnce(
      new Response(null, { status: 403 })
    );
    await expect(
      load({ url: "logements://14/1/2" }, controller)
    ).rejects.toThrow("403");
  });

  it("prévient quand le plan IGN est injoignable et fournit les hachures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(loadIgnStyle).mockRejectedValue(new Error("hors ligne"));
    const { map } = await open();
    expect(props.onPlanError).toHaveBeenCalled();
    map.handlers.styleimagemissing({ id: "autre" });
    expect(map.addImage).not.toHaveBeenCalled();
    map.handlers.styleimagemissing({ id: "logements-hachures" });
    expect(map.addImage).toHaveBeenCalledTimes(1);
    map.handlers.styleimagemissing({ id: "logements-rayures-COUNTED" });
    expect(map.addImage).toHaveBeenCalledTimes(2);
  });

  it("incline la carte en relief, puis la remet à plat", async () => {
    const { map, rerender } = await open();
    const visibility = () =>
      map.setLayoutProperty.mock.calls
        .filter(([id]) => id === "relief-connu")
        .at(-1);
    expect(visibility()).toEqual(["relief-connu", "visibility", "none"]);
    expect(map.dragRotate.enable).not.toHaveBeenCalled();

    rerender(<HousingMapCanvas {...props} relief />);
    expect(visibility()).toEqual(["relief-connu", "visibility", "visible"]);
    expect(map.easeTo).toHaveBeenLastCalledWith({ pitch: 50 });
    expect(map.dragRotate.enable).toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Zoomez");
    map.zoom = 16.2;
    act(() => map.handlers.zoom({}));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    rerender(<HousingMapCanvas {...props} />);
    expect(map.easeTo).toHaveBeenLastCalledWith({ pitch: 0, bearing: 0 });
    expect(map.dragRotate.disable).toHaveBeenCalled();
    expect(map.removeControl).toHaveBeenCalled();
    expect(visibility()).toEqual(["relief-connu", "visibility", "none"]);
  });

  it("rouvre le relief comme il était, et un volume donne son bâtiment", async () => {
    const camera = {
      center: [2.4, 48.7] as [number, number],
      zoom: 17,
      pitch: 35,
      bearing: 20,
    };
    const { map } = await open({ camera, relief: true });
    expect(map.options).toMatchObject({ pitch: 35, bearing: 20 });
    map.under = [
      {
        layers: ["relief-connu"],
        properties: { id: "c1", building: "b1", category: "COUNTED" },
      },
    ];
    map.handlers.click({ point: {} });
    expect(props.onSelect).toHaveBeenLastCalledWith({
      id: "b1",
      category: "COUNTED",
      reliability: null,
    });
  });
});

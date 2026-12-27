import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import HousingBuildingRelief from "@/components/housing/housing-building-relief";
import { reliefLayers, reliefStyle } from "@/lib/housing-building-relief";
import { loadIgnStyle } from "@/lib/ign-plan";
import { HousingGroupDetail } from "@/models/housing";
import { housingGroup } from "../mocks/housing";

vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));
vi.mock("@/lib/map-themes", () => {
  const themes: never[] = [];
  return { useMapThemes: () => themes };
});
vi.mock("@/lib/ign-plan", async (original) => ({
  ...(await original<typeof import("@/lib/ign-plan")>()),
  loadIgnStyle: vi.fn(),
}));

type Handler = (event: unknown) => void;
const maps = vi.hoisted(
  () =>
    [] as {
      options: Record<string, unknown>;
      handlers: Record<string, Handler>;
      under: { properties: { id: string } }[];
      canvas: HTMLCanvasElement;
      setPaintProperty: ReturnType<typeof vi.fn>;
      addImage: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
    }[]
);
vi.mock("@/lib/maplibre", () => {
  class Map {
    handlers: Record<string, Handler> = {};
    under = [];
    canvas = document.createElement("canvas");
    setPaintProperty = vi.fn();
    addImage = vi.fn();
    addControl = vi.fn();
    remove = vi.fn();
    constructor(public options: Record<string, unknown>) {
      maps.push(this);
    }
    on(type: string, layer: string | Handler, handler?: Handler) {
      this.handlers[type] = (handler ?? layer) as Handler;
    }
    getCanvas = () => this.canvas;
    queryRenderedFeatures = () => this.under;
  }
  return {
    default: { Map, NavigationControl: class {} },
  };
});

const geometry = {
  type: "MultiPolygon" as const,
  coordinates: [
    [
      [
        [1, 2],
        [3, 2],
        [3, 4],
        [1, 2],
      ],
    ],
  ],
};
const construction = (
  id: string,
  height: number | null,
  fictiveHeight = false
) => ({
  id,
  addresses: [`${id} Rue Haute`],
  housingCount: 25,
  height,
  fictiveHeight,
  place: "R-12",
  notes: [],
});
const detail: HousingGroupDetail = {
  group: housingGroup(),
  geometry,
  shapes: { c1: geometry, c2: geometry, c3: geometry },
  territories: [{ ...housingGroup().territories[0], geometry }],
  sources: [],
  hypotheses: [],
  breakdown: {
    constructions: [
      construction("c1", 17.4),
      construction("c2", 3, true),
      construction("c3", null),
      construction("sans-forme", 8),
    ],
    addresses: [],
  },
  history: [],
};

describe("Bâtiment en relief", () => {
  beforeEach(() => {
    maps.length = 0;
    vi.mocked(loadIgnStyle).mockRejectedValue(new Error("hors ligne"));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("donne sa hauteur à chaque construction située", () => {
    const { sources } = reliefStyle(null, [], detail);
    const { data } = sources.constructions as {
      data: { features: { properties: unknown }[] };
    };
    expect(data.features.map(({ properties }) => properties)).toEqual([
      { id: "c1", supposed: false, height: 17.4 },
      { id: "c2", supposed: true, height: 3 },
      { id: "c3", supposed: false },
    ]);
  });

  it("détaille la construction touchée, sans recréer la carte après une correction", async () => {
    const { rerender, unmount } = render(
      <HousingBuildingRelief detail={detail} />
    );
    await waitFor(() => expect(maps).toHaveLength(1));
    const [map] = maps;
    expect(map.options).toMatchObject({
      bounds: [1, 2, 3, 4],
      pitch: 50,
      cooperativeGestures: true,
    });
    act(() => map.handlers.load({}));
    expect(screen.getByText(/Touchez une construction/)).toBeInTheDocument();
    expect(screen.getByText(/Rayé/)).toHaveTextContent("À plat");

    map.under = [{ properties: { id: "c1" } }];
    act(() => map.handlers.click({ point: {} }));
    expect(screen.getByText("c1 Rue Haute")).toBeInTheDocument();
    expect(screen.getByText("R-12 · Hauteur : environ 17 m")).toBeVisible();
    const paint = reliefLayers("c1").find(({ id }) => id === "fiche-connu")!
      .paint as Record<string, unknown>;
    expect(map.setPaintProperty).toHaveBeenCalledWith(
      "fiche-connu",
      "fill-extrusion-color",
      paint["fill-extrusion-color"]
    );
    map.under = [];
    act(() => map.handlers.click({ point: {} }));
    expect(screen.queryByText("c1 Rue Haute")).not.toBeInTheDocument();

    map.handlers.mouseenter({});
    expect(map.canvas.style.cursor).toBe("pointer");
    map.handlers.mouseleave({});
    expect(map.canvas.style.cursor).toBe("");
    map.handlers["style.load"]({});
    expect(map.addImage.mock.calls.map(([id]) => id)).toEqual([
      "fiche-rayures",
      "fiche-rayures-choisie",
    ]);

    rerender(<HousingBuildingRelief detail={{ ...detail }} />);
    expect(maps).toHaveLength(1);
    unmount();
    expect(map.remove).toHaveBeenCalled();
  });
});

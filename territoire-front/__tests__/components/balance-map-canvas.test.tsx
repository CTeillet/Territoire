import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import BalanceMapCanvas from "@/components/housing/balance/balance-map-canvas";
import { balanceGeoJson } from "@/lib/housing-balance-map";
import { loadIgnStyle } from "@/lib/ign-plan";
import { MapBounds } from "@/models/housing-map";

vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));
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
      setData: ReturnType<typeof vi.fn>;
      setFilter: ReturnType<typeof vi.fn>;
      fitBounds: ReturnType<typeof vi.fn>;
      addImage: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
    }[]
);

vi.mock("@/lib/maplibre", () => {
  class Map {
    handlers: Record<string, Handler> = {};
    under = [];
    canvas = document.createElement("canvas");
    touchZoomRotate = { disableRotation: vi.fn() };
    keyboard = { disableRotation: vi.fn() };
    setData = vi.fn();
    setFilter = vi.fn();
    fitBounds = vi.fn();
    addImage = vi.fn();
    addControl = vi.fn();
    remove = vi.fn();
    constructor(public options: Record<string, unknown>) {
      maps.push(this);
    }
    on(type: string, layer: string | Handler, handler?: Handler) {
      this.handlers[type] = (handler ?? layer) as Handler;
    }
    hasImage = () => false;
    getSource = () => ({ setData: this.setData });
    getCanvas = () => this.canvas;
    queryRenderedFeatures = () => this.under;
  }
  return { default: { Map, NavigationControl: class {} } };
});

const bounds: MapBounds = [1, 2, 3, 4];
const props = {
  content: balanceGeoJson([], []),
  bounds,
  themes: [],
  selectedId: null,
  onSelect: vi.fn(),
};

describe("Dessin de la carte des écarts", () => {
  beforeEach(() => {
    maps.length = 0;
    vi.clearAllMocks();
    vi.mocked(loadIgnStyle).mockRejectedValue(new Error("hors ligne"));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("suit les filtres et le territoire choisi sans se recréer", async () => {
    const { rerender, unmount } = render(<BalanceMapCanvas {...props} />);
    await waitFor(() => expect(maps).toHaveLength(1));
    const [map] = maps;
    // Ne retient pas le défilement de la page
    expect(map.options).toMatchObject({ bounds, cooperativeGestures: true });
    map.handlers.load({});
    await waitFor(() => expect(map.setFilter).toHaveBeenCalled());
    expect(map.fitBounds).not.toHaveBeenCalled();

    rerender(
      <BalanceMapCanvas
        {...props}
        content={balanceGeoJson([], [])}
        bounds={[5, 6, 7, 8]}
        selectedId="t1"
      />
    );
    expect(map.fitBounds).toHaveBeenCalledWith([5, 6, 7, 8], expect.anything());
    expect(map.setFilter).toHaveBeenLastCalledWith("ecarts-choisi", [
      "==",
      ["get", "id"],
      "t1",
    ]);
    expect(map.setData).toHaveBeenCalledTimes(4);
    expect(maps).toHaveLength(1);
    unmount();
    expect(map.remove).toHaveBeenCalled();
  });

  it("donne le territoire touché", async () => {
    render(<BalanceMapCanvas {...props} />);
    await waitFor(() => expect(maps).toHaveLength(1));
    const [map] = maps;
    map.under = [{ properties: { id: "t1" } }];
    map.handlers.click({ point: {} });
    expect(props.onSelect).toHaveBeenLastCalledWith("t1");
    map.under = [];
    map.handlers.click({ point: {} });
    expect(props.onSelect).toHaveBeenLastCalledWith(null);
    map.handlers.mouseenter({});
    expect(map.canvas.style.cursor).toBe("pointer");
    map.handlers.mouseleave({});
    expect(map.canvas.style.cursor).toBe("");
    map.handlers.styleimagemissing({ id: "autre" });
    expect(map.addImage).not.toHaveBeenCalled();
    map.handlers.styleimagemissing({ id: "ecarts-hachures" });
    expect(map.addImage).toHaveBeenCalledTimes(1);
  });
});

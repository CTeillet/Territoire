import { describe, expect, it } from "vitest";
import type { StyleSpecification } from "maplibre-gl";
import {
  backgroundVisibility,
  boundsOf,
  buildingFilter,
  hatchImage,
  heightLabel,
  housingLayers,
  housingMapStyle,
  stripesImage,
  territoryMask,
  tileApiUrl,
  tileUrl,
} from "@/lib/housing-map";
import {
  housingMapTarget,
  housingMapUrl,
  readHousingMapState,
} from "@/lib/housing-map-state";
import { reviewNeighbours } from "@/lib/housing-review";
import { mapData, mapTerritory } from "../mocks/housing-map";

const plan = {
  version: 8,
  sources: { plan_ign: { type: "vector", url: "https://exemple.test" } },
  layers: [
    layer("routes", "routier_route"),
    layer("rues", "toponyme_routier_odonyme_lin"),
    { ...layer("cachee", "routier_route"), layout: { visibility: "none" } },
  ],
} as StyleSpecification;

function layer(id: string, source: string) {
  return { id, type: "line", source: "plan_ign", "source-layer": source };
}

describe("Carte des bâtiments", () => {
  it("demande les tuiles de la version affichée, par l'API", () => {
    const url = tileUrl("a b")
      .replace("{z}", "14")
      .replace("{x}", "8300")
      .replace("{y}", "5647");
    expect(tileApiUrl(url)).toBe(
      "/api/logements/carte/tuiles/14/8300/5647?version=a%20b"
    );
  });

  it("pose les bâtiments au-dessus du plan, les photos en dessous", () => {
    const ids = housingMapStyle(plan, [], mapData()).layers.map(({ id }) => id);
    expect(ids[0]).toBe("photos-ign");
    expect(ids.indexOf("batiments-fond")).toBeGreaterThan(ids.indexOf("rues"));
    expect(ids.at(-1)).toBe("batiment-choisi");
  });

  it("garde bâtiments et constructions physiques dans deux couches distinctes", () => {
    const sources = new Set(
      housingLayers(14)
        .map(({ layer }) => "source-layer" in layer && layer["source-layer"])
        .filter(Boolean)
    );
    expect(sources).toEqual(new Set(["batiments", "constructions"]));
  });

  it("ne montre qu'un fond à la fois, en gardant les noms de rue sur les photos", () => {
    const style = housingMapStyle(plan, [], mapData());
    const visible = (background: "PLAN" | "PHOTOS") =>
      backgroundVisibility(style, background)
        .filter((item) => item.visible)
        .map(({ id }) => id);
    expect(visible("PLAN")).toEqual(["routes", "rues"]);
    expect(visible("PHOTOS")).toEqual(["photos-ign", "rues"]);
  });

  it("se dessine sans le plan IGN", () => {
    const style = housingMapStyle(null, [], mapData());
    expect(style.glyphs).toContain("data.geopf.fr");
    expect(backgroundVisibility(style, "PHOTOS")).toEqual([
      { id: "photos-ign", visible: true },
    ]);
  });

  it("ne donne un volume qu'aux hauteurs connues, et estompe sans transparence", () => {
    const volumes = (pendingOnly: boolean) =>
      housingLayers(14, { pendingOnly, territoryId: null }).filter(
        ({ relief }) => relief
      );
    expect(volumes(false)).toHaveLength(3);
    for (const { filter, layer } of volumes(false)) {
      expect(JSON.stringify(filter)).toContain('["has","height"]');
      expect(layer.layout?.visibility).toBe("none");
    }
    expect(JSON.stringify(volumes(false))).not.toContain("#e5e7eb],");
    expect(JSON.stringify(volumes(true)[0].layer.paint)).toMatch(
      /^{"fill-extrusion-height":\["get","height"\],"fill-extrusion-color":\["case"/
    );
  });

  it("raye les hauteurs supposées dans la couleur de l'état", () => {
    expect([...stripesImage("logements-rayures-COUNTED")!.data.slice(0, 4)]) //
      .toEqual([0x16, 0xa3, 0x4a, 255]);
    expect([...stripesImage("logements-rayures-")!.data.slice(0, 3)]) //
      .toEqual([0xd1, 0xd5, 0xdb]);
    expect(stripesImage("autre")).toBeNull();
  });

  it.each([
    [[], "Hauteur inconnue"],
    [[[null, true]], "Hauteur inconnue"],
    [[[17.4, false]], "Hauteur : environ 17 m"],
    [
      [
        [3.6, false],
        [17.4, false],
        [30, true],
      ],
      "Hauteur : de 4 à 17 m",
    ],
    [[[5, true]], "Hauteur supposée : 5 m, faute de mesure"],
  ] as [[number | null, boolean][], string][])(
    "dit la hauteur de %j",
    (values, label) => {
      expect(
        heightLabel(
          values.map(([height, fictiveHeight]) => ({ height, fictiveHeight }))
        )
      ).toBe(label);
    }
  );

  it("combine la légende et le filtre de la page", () => {
    const own = ["has", "building"] as never;
    const shown = ["in", ["get", "category"], ["literal", ["COUNTED"]]];
    expect(buildingFilter(own, ["COUNTED"], "ALL")).toEqual([
      "all",
      own,
      shown,
    ]);
    expect(buildingFilter(own, ["COUNTED"], "REVIEW")).toEqual([
      "all",
      own,
      shown,
      ["==", ["get", "category"], "REVIEW"],
    ]);
    expect(buildingFilter(own, ["COUNTED"], "PROPOSAL")).toEqual([
      "all",
      own,
      shown,
      ["in", "PROPOSAL", ["coalesce", ["get", "insights"], ""]],
    ]);
  });

  it("n'estompe en mode « À traiter » que ce qui ne demande rien", () => {
    const opacity = (pendingOnly: boolean) =>
      housingLayers(14, { pendingOnly, territoryId: null }).find(
        ({ layer }) => layer.id === "batiments-trait"
      )!.layer.paint;
    expect(opacity(false)).toMatchObject({ "line-opacity": 1 });
    expect(opacity(true)).toMatchObject({
      "line-opacity": [
        "case",
        [
          "in",
          ["get", "category"],
          ["literal", ["PROPOSAL", "TO_DISTRIBUTE", "CONTRADICTION", "REVIEW"]],
        ],
        1,
        0.2,
      ],
    });
  });

  it("voile tout sauf le territoire choisi, ses trous compris", () => {
    expect(territoryMask(null).features).toEqual([]);
    const { geometry } = mapTerritory();
    if (geometry.type !== "Polygon") throw new Error("polygone attendu");
    const [outer] = geometry.coordinates;
    const hole = outer.map(([x, y]) => [x + 0.001, y + 0.001]);
    const mask = territoryMask(
      mapTerritory({
        geometry: {
          type: "MultiPolygon",
          coordinates: [[outer, hole], [outer]],
        },
      })
    ).features[0].geometry;
    if (mask.type !== "MultiPolygon") throw new Error("multipolygone attendu");
    expect(mask.coordinates[0]).toHaveLength(3);
    expect(mask.coordinates[1]).toEqual([hole]);

    const ids = housingLayers(14).map(({ layer }) => layer.id);
    const position = ids.indexOf("territoire-masque");
    expect(position).toBeGreaterThan(ids.indexOf("batiments-lettre"));
    expect(position).toBeLessThan(ids.indexOf("territoires-trait"));
  });

  it("cadre un territoire en plusieurs morceaux", () => {
    const { geometry } = mapTerritory();
    if (geometry.type !== "Polygon") throw new Error("polygone attendu");
    expect(
      boundsOf({
        type: "MultiPolygon",
        coordinates: [geometry.coordinates, [[[3, 49] as number[]]]],
      })
    ).toEqual([2.37, 48.7, 3, 49]);
  });

  it("dessine des hachures qui se raccordent", () => {
    const { width, height, data } = hatchImage();
    expect(data).toHaveLength(width * height * 4);
    expect(new Set(data.filter((_, index) => index % 4 === 0)).size).toBe(2);
  });
});

describe("État de la carte", () => {
  it("donne aux fiches l'adresse qui les montre sur la carte", () => {
    const read = (url: string) =>
      housingMapTarget(new URL(url, "https://exemple.test").searchParams);
    expect(read(housingMapUrl({ batiment: "a b" }))).toEqual({
      buildingId: "a b",
      territoryId: null,
    });
    expect(read(housingMapUrl({ territoire: "t1" }))).toEqual({
      buildingId: null,
      territoryId: "t1",
    });
    expect(read("/territoires/logements")).toBeNull();
  });

  it("repart de zéro si l'état gardé est illisible", () => {
    sessionStorage.setItem("housing-map", "{");
    expect(readHousingMapState()).toMatchObject({
      background: "PLAN",
      camera: null,
    });
    sessionStorage.clear();
  });

  it("retrouve les voisins d'un bâtiment sorti de la liste", () => {
    const trail = ["a", "b", "c", "d"];
    expect(reviewNeighbours(["a", "c"], "c", trail)).toEqual({
      index: 1,
      previous: "a",
      next: null,
    });
    expect(reviewNeighbours(["a", "d"], "b", trail)).toEqual({
      index: -1,
      previous: "a",
      next: "d",
    });
    expect(reviewNeighbours(["a"], "z", trail).next).toBe("a");
    expect(reviewNeighbours([], null, trail).next).toBeNull();
  });
});

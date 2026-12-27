import { describe, expect, it } from "vitest";
import type { StyleSpecification } from "maplibre-gl";
import {
  backgroundVisibility,
  boundsOf,
  buildingFilter,
  hatchImage,
  housingLayers,
  housingMapStyle,
  tileApiUrl,
  tileUrl,
} from "@/lib/housing-map";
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

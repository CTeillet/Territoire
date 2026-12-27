/**
 * Carte des écarts (MapLibre) : chaque territoire à la couleur de sa catégorie, hachuré si son nombre est un minimum.
 * Mêmes contours que la carte des bâtiments (cf. housing-map.ts), sans les bâtiments.
 */
import type { FeatureCollection } from "geojson";
import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  StyleSpecification,
} from "maplibre-gl";
import { isMinimum, RankedTerritory } from "@/lib/housing-balance";
import { MAP_FONT, planOrBlank } from "@/lib/housing-map";
import { BALANCE_CATEGORY } from "@/models/housing-balance";
import { HousingMapTerritory } from "@/models/housing-map";
import { PlanTheme } from "@/models/plan-theme";

export const BALANCE_FILL = "ecarts-fond";
export const BALANCE_SELECTED = "ecarts-choisi";
export const BALANCE_HATCH = "ecarts-hachures";
const SHAPES = "ecarts";
const NAMES = "ecarts-noms";

export type BalanceGeoJson = Record<
  typeof SHAPES | typeof NAMES,
  FeatureCollection
>;

/** Territoires classés ou non, avec leur contour ; sans contour (aucun pâté), un territoire n'y est pas. */
export function balanceGeoJson(
  ranked: readonly RankedTerritory[],
  shapes: readonly HousingMapTerritory[]
): BalanceGeoJson {
  const byId = new Map(shapes.map((shape) => [shape.id, shape]));
  const found = ranked.flatMap((item) => {
    const shape = byId.get(item.territory.id);
    if (!shape) return [];
    const properties = {
      id: item.territory.id,
      name: item.territory.name,
      category: item.category ?? "NONE",
      minimum: item.category !== null && isMinimum(item.territory),
    };
    return [{ shape, properties }];
  });
  const collection = (
    geometry: (shape: HousingMapTerritory) => GeoJSON.Geometry
  ): FeatureCollection => ({
    type: "FeatureCollection",
    features: found.map(({ shape, properties }) => ({
      type: "Feature",
      properties,
      geometry: geometry(shape),
    })),
  });
  return {
    [SHAPES]: collection(({ geometry }) => geometry),
    [NAMES]: collection(({ label }) => ({ type: "Point", coordinates: label })),
  };
}

export const balanceSelected = (id: string | null): FilterSpecification => [
  "==",
  ["get", "id"],
  id ?? "",
];

/** Couches, de la plus basse à la plus haute. */
function balanceLayers(): LayerSpecification[] {
  const category: ExpressionSpecification = ["get", "category"];
  return [
    {
      id: BALANCE_FILL,
      type: "fill",
      source: SHAPES,
      paint: {
        "fill-color": [
          "match",
          category,
          ...Object.entries(BALANCE_CATEGORY).flatMap(([key, { color }]) => [
            key,
            color,
          ]),
          "#ffffff",
        ] as unknown as ExpressionSpecification,
        "fill-opacity": ["case", ["==", category, "NONE"], 0.35, 0.75],
      },
    },
    {
      id: BALANCE_HATCH,
      type: "fill",
      source: SHAPES,
      filter: ["get", "minimum"],
      paint: { "fill-pattern": BALANCE_HATCH },
    },
    {
      id: "ecarts-trait",
      type: "line",
      source: SHAPES,
      paint: {
        "line-color": "#374151",
        // De loin, des contours épais cacheraient les couleurs
        "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.2, 14, 1],
      },
    },
    {
      id: BALANCE_SELECTED,
      type: "line",
      source: SHAPES,
      filter: balanceSelected(null),
      paint: { "line-color": "#111827", "line-width": 4 },
    },
    {
      id: NAMES,
      type: "symbol",
      source: NAMES,
      minzoom: 13,
      layout: {
        "text-field": ["get", "name"],
        "text-font": MAP_FONT,
        "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10, 16, 15],
      },
      paint: {
        "text-color": "#111827",
        "text-halo-color": "#ffffff",
        "text-halo-width": 2,
      },
    },
  ];
}

/** Plan IGN et territoires ; fond uni si le plan est injoignable. */
export function balanceMapStyle(
  plan: StyleSpecification | null,
  themes: readonly PlanTheme[],
  content: BalanceGeoJson
): StyleSpecification {
  const base = planOrBlank(plan, themes);
  return {
    ...base,
    sources: {
      ...base.sources,
      ...Object.fromEntries(
        Object.entries(content).map(([id, data]) => [
          id,
          { type: "geojson" as const, data },
        ])
      ),
    },
    layers: [...base.layers, ...balanceLayers()],
  };
}

/** Hachures blanches posées sur la couleur, 8 pixels de côté. */
export function balanceHatch() {
  const size = 8;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if ((x + y) % size < 2)
        data.set([255, 255, 255, 210], (y * size + x) * 4);
  return { width: size, height: size, data };
}

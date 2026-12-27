/**
 * Fiche d'un bâtiment en relief (MapLibre) : ses constructions à leur hauteur, avec les territoires autour. Mêmes
 * règles que la carte des bâtiments (cf. housing-map.ts) : hauteur supposée rayée, hauteur inconnue à plat.
 */
import type { Feature, FeatureCollection } from "geojson";
import type {
  ExpressionSpecification,
  LayerSpecification,
  StyleSpecification,
} from "maplibre-gl";
import { MAP_FONT, planOrBlank, stripes } from "@/lib/housing-map";
import { closeTerritories, HousingGroupDetail } from "@/models/housing";
import { PlanTheme } from "@/models/plan-theme";

const STORAGE_KEY = "housing-building-relief";

export function readRelief(): boolean {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveRelief(relief: boolean) {
  try {
    sessionStorage.setItem(STORAGE_KEY, relief ? "1" : "0");
  } catch {
    // Stockage refusé : le bâtiment suivant s'ouvrira à plat
  }
}

/** Au moins une construction située dont la hauteur est connue ou supposée. */
export const hasRelief = ({ breakdown, shapes }: HousingGroupDetail) =>
  breakdown.constructions.some(
    ({ id, height }) => height !== null && shapes[id]
  );

const COLOR = "#ef4444";
/** Ni le rouge des façades à l'ombre, ni le bleu des territoires. */
const CHOSEN = "#f59e0b";
const STRIPES = "fiche-rayures";
const STRIPES_CHOSEN = "fiche-rayures-choisie";
/** Couches qui répondent au toucher, chacune sans les constructions des autres. */
export const CONSTRUCTION_LAYERS = [
  "fiche-plat",
  "fiche-connu",
  "fiche-suppose",
];

/** Motifs des hauteurs supposées, à donner à la carte avant ses constructions. */
export const reliefImages = () => ({
  [STRIPES]: stripes(COLOR),
  [STRIPES_CHOSEN]: stripes(CHOSEN),
});

/** Couches de TMS, de la plus basse à la plus haute, avec cette construction en évidence. */
export function reliefLayers(selectedId: string | null): LayerSpecification[] {
  const chosen = (yes: string, no: string): ExpressionSpecification => [
    "case",
    ["==", ["get", "id"], selectedId ?? ""],
    yes,
    no,
  ];
  const known: ExpressionSpecification = ["has", "height"];
  const supposed: ExpressionSpecification = ["get", "supposed"];
  const territoryColor: ExpressionSpecification = [
    "case",
    ["get", "business"],
    "#4b5563",
    "#1d4ed8",
  ];
  return [
    {
      id: "fiche-territoires-fond",
      type: "fill",
      source: "territoires",
      paint: { "fill-color": territoryColor, "fill-opacity": 0.08 },
    },
    {
      id: "fiche-territoires-trait",
      type: "line",
      source: "territoires",
      paint: { "line-color": territoryColor, "line-width": 2.5 },
    },
    {
      id: "fiche-plat",
      type: "fill",
      source: "constructions",
      filter: ["!", known],
      paint: { "fill-color": chosen(CHOSEN, COLOR), "fill-opacity": 0.6 },
    },
    {
      id: "fiche-connu",
      type: "fill-extrusion",
      source: "constructions",
      filter: ["all", known, ["!", supposed]],
      paint: {
        "fill-extrusion-height": ["get", "height"],
        "fill-extrusion-color": chosen(CHOSEN, COLOR),
      },
    },
    {
      id: "fiche-suppose",
      type: "fill-extrusion",
      source: "constructions",
      filter: ["all", known, supposed],
      paint: {
        "fill-extrusion-height": ["get", "height"],
        "fill-extrusion-pattern": chosen(STRIPES_CHOSEN, STRIPES),
      },
    },
    {
      id: "fiche-territoires-nom",
      type: "symbol",
      source: "noms",
      layout: {
        "text-field": ["get", "name"],
        "text-font": MAP_FONT,
        "text-size": 15,
      },
      paint: {
        "text-color": "#1e3a8a",
        "text-halo-color": "#ffffff",
        "text-halo-width": 2,
      },
    },
  ];
}

const collection = (features: Feature[]): FeatureCollection => ({
  type: "FeatureCollection",
  features,
});

/** Plan IGN, territoires et constructions ; fond uni si le plan est injoignable. */
export function reliefStyle(
  plan: StyleSpecification | null,
  themes: readonly PlanTheme[],
  { breakdown, shapes, ...detail }: HousingGroupDetail
): StyleSpecification {
  const base = planOrBlank(plan, themes);
  const close = new Set(
    closeTerritories({ breakdown, shapes, ...detail }).map(({ id }) => id)
  );
  const territories = detail.territories.map(
    ({ id, name, business, geometry }): Feature => ({
      type: "Feature",
      properties: { id, name, business },
      geometry,
    })
  );
  const constructions = breakdown.constructions.flatMap(
    ({ id, height, fictiveHeight }): Feature[] =>
      shapes[id]
        ? [
            {
              type: "Feature",
              properties: {
                id,
                supposed: fictiveHeight,
                ...(height !== null && { height }),
              },
              geometry: shapes[id],
            },
          ]
        : []
  );
  return {
    ...base,
    sources: {
      ...base.sources,
      territoires: { type: "geojson", data: collection(territories) },
      noms: {
        type: "geojson",
        data: collection(
          territories.filter(({ properties }) => close.has(properties?.id))
        ),
        // De grandes tuiles : un nom par territoire, et non un par tuile traversée
        maxzoom: 12,
      },
      constructions: { type: "geojson", data: collection(constructions) },
    },
    layers: [...base.layers, ...reliefLayers(null)],
  };
}

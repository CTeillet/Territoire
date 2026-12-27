/**
 * Carte des bâtiments (MapLibre) : style, couches et filtres, sans la carte elle-même. Les emprises viennent de l'API
 * par tuiles vectorielles, en deux couches à ne pas confondre : « batiments » (groupes de la BDNB, qui portent le
 * nombre de logements) et « constructions » (constructions physiques d'un groupe, qui portent une hauteur).
 *
 * Vue en relief : chaque construction prend sa hauteur, sans exagération. Une hauteur supposée par la BDNB est rayée ;
 * une hauteur inconnue laisse le bâtiment à plat.
 */
import type { Feature, FeatureCollection } from "geojson";
import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  StyleSpecification,
} from "maplibre-gl";
import { filterStyle, MAP_MAX_ZOOM, STREET_NAMES_SOURCE } from "@/lib/ign-plan";
import type { HousingFilter } from "@/models/housing";
import {
  HOUSING_MAP_CATEGORIES,
  HousingMapBackground,
  HousingMapCategory,
  HousingMapData,
  HousingMapLayer,
  HousingMapTerritory,
  MapBounds,
  PENDING_CATEGORIES,
} from "@/models/housing-map";
import type { PlanTheme } from "@/models/plan-theme";

/** Protocole des tuiles, servi par authFetch : le jeton est ajouté, et renouvelé s'il a expiré. */
export const TILE_PROTOCOL = "logements";
export const HATCH_IMAGE = "logements-hachures";
export const BUILDINGS_FILL = "batiments-fond";
export const BUILDINGS_HATCH = "batiments-hachures";
export const TERRITORIES_FILL = "territoires-fond";
const RELIEF_LAYERS = ["relief-connu", "relief-inconnu", "relief-suppose"];
/** Couches qui répondent au toucher d'un bâtiment. */
export const BUILDING_TARGETS = [
  BUILDINGS_FILL,
  BUILDINGS_HATCH,
  ...RELIEF_LAYERS,
];
/** Les tuiles ne donnent les constructions qu'à partir de ce zoom. */
export const RELIEF_ZOOM = 16;
/** Inclinaison en degrés : celle de l'ouverture, et la plus forte. */
export const RELIEF_PITCH = 50;
export const MAX_PITCH = 60;

const PHOTOS = "photos-ign";
/** Photographies aériennes de l'IGN : tuiles images, jusqu'au zoom 19. */
const PHOTOS_URL =
  "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";
const GLYPHS_URL =
  "https://data.geopf.fr/annexes/ressources/vectorTiles/fonts/{fontstack}/{range}.pbf";
export const MAP_FONT = ["Source Sans Pro Bold"];

/** Vue à plat, nord en haut. */
export const FLAT_MAP = {
  maxZoom: MAP_MAX_ZOOM,
  maxPitch: 0,
  pitchWithRotate: false,
  dragRotate: false,
  touchPitch: false,
  attributionControl: {
    customAttribution:
      '&copy; <a href="https://www.ign.fr/">IGN</a> – BDNB, CSTB (Licence Ouverte 2.0)',
  },
};

export const mapLocale = (title: string) => ({
  "NavigationControl.ZoomIn": "Zoomer",
  "NavigationControl.ZoomOut": "Dézoomer",
  "NavigationControl.ResetBearing": "Remettre le nord en haut",
  "AttributionControl.ToggleAttribution": "Afficher les sources",
  "Map.Title": title,
});

/** Carte au milieu d'une longue page, qui ne doit pas retenir le défilement (`cooperativeGestures`). */
export const COOPERATIVE_LOCALE = {
  "CooperativeGesturesHandler.WindowsHelpText":
    "Ctrl + molette pour zoomer sur la carte",
  "CooperativeGesturesHandler.MacHelpText":
    "⌘ + défilement pour zoomer sur la carte",
  "CooperativeGesturesHandler.MobileHelpText":
    "Deux doigts pour déplacer la carte",
};

/** Plan IGN avec ses thèmes, ou de quoi écrire les noms s'il est injoignable. */
export const planOrBlank = (
  plan: StyleSpecification | null,
  themes: readonly PlanTheme[]
): StyleSpecification =>
  plan
    ? filterStyle(plan, themes)
    : { version: 8, glyphs: GLYPHS_URL, sources: {}, layers: [] };
const OUTLINE_COLOR = "#1d4ed8";

const category: ExpressionSpecification = ["get", "category"];
const colors = [
  "match",
  category,
  ...Object.entries(HOUSING_MAP_CATEGORIES).flatMap(([key, { color }]) => [
    key,
    color,
  ]),
  "#9ca3af",
] as unknown as ExpressionSpecification;
const letters = [
  "match",
  category,
  ...Object.entries(HOUSING_MAP_CATEGORIES).flatMap(([key, { letter }]) =>
    letter ? [key, letter] : []
  ),
  "",
] as unknown as ExpressionSpecification;
/** Plus c'est sûr, plus c'est plein. */
const reliabilityOpacity: ExpressionSpecification = [
  "match",
  ["get", "reliability"],
  "HIGH",
  0.75,
  "MEDIUM",
  0.55,
  "LOW",
  0.4,
  0.35,
];
const lineWidth: ExpressionSpecification = [
  "case",
  ["==", ["get", "corrected"], true],
  3.5,
  1.2,
];
const uncertain: ExpressionSpecification = [
  "in",
  ["get", "reliability"],
  ["literal", ["MEDIUM", "LOW"]],
];

/** Bâtiment estompé dans la vue en relief, où une couche n'a qu'une seule opacité. */
const PALE = "#e5e7eb";
const STRIPES = "logements-rayures-";

/** Couleur mêlée de blanc : dans la vue en relief, elle remplace la transparence. */
const lighten = (color: string, amount: number) =>
  `#${[1, 3, 5]
    .map((start) => parseInt(color.slice(start, start + 2), 16))
    .map((value) => Math.round(value + (255 - value) * amount))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
/** Plus c'est sûr, plus la couleur est franche. */
const reliefColor = [
  "match",
  category,
  ...Object.entries(HOUSING_MAP_CATEGORIES).flatMap(([key, { color }]) => [
    key,
    [
      "match",
      ["get", "reliability"],
      "MEDIUM",
      lighten(color, 0.35),
      "LOW",
      lighten(color, 0.55),
      lighten(color, 0.1),
    ],
  ]),
  PALE,
] as unknown as ExpressionSpecification;

/** Ce que la carte met en avant, en estompant le reste. */
export interface HousingMapEmphasis {
  /** Mode « À traiter ». */
  pendingOnly: boolean;
  territoryId: string | null;
}

const NO_EMPHASIS: HousingMapEmphasis = {
  pendingOnly: false,
  territoryId: null,
};

interface HousingLayer {
  /** Case de la légende qui la montre ou la cache ; toujours là sinon. */
  group?: HousingMapLayer;
  /** Seulement dans la vue en relief. */
  relief?: true;
  /** Filtrée par la légende et par les filtres de la page. */
  filter?: FilterSpecification;
  layer: LayerSpecification;
}

/** Couches de TMS, de la plus basse à la plus haute. */
export function housingLayers(
  minZoom: number,
  { pendingOnly, territoryId }: HousingMapEmphasis = NO_EMPHASIS
): HousingLayer[] {
  /** Valeur d'un bâtiment, ou celle d'un bâtiment estompé. */
  const pendingFirst = (
    value: number | ExpressionSpecification,
    dimmed: number
  ) =>
    pendingOnly
      ? ([
          "case",
          ["in", category, ["literal", PENDING_CATEGORIES]],
          value,
          dimmed,
        ] as ExpressionSpecification)
      : value;
  /** Valeur du territoire mis en évidence, des autres, et de tous s'il n'y en a pas. */
  const territoryFirst = (chosen: number, others: number, all: number) =>
    territoryId
      ? ([
          "case",
          ["==", ["get", "id"], territoryId],
          chosen,
          others,
        ] as ExpressionSpecification)
      : all;
  const buildings = {
    source: "batiments",
    "source-layer": "batiments",
    minzoom: minZoom,
  };
  const isPending = [
    "in",
    category,
    ["literal", PENDING_CATEGORIES],
  ] as ExpressionSpecification;
  /** Volumes d'une couche de la vue en relief. */
  const volumes = (
    id: string,
    filter: ExpressionSpecification,
    paint: object
  ): HousingLayer => ({
    group: "BUILDINGS",
    relief: true,
    filter: ["all", ["has", "height"], filter],
    layer: {
      id,
      type: "fill-extrusion",
      source: "batiments",
      "source-layer": "constructions",
      minzoom: RELIEF_ZOOM,
      layout: { visibility: "none" },
      paint: { "fill-extrusion-height": ["get", "height"], ...paint },
    },
  });
  const supposed: ExpressionSpecification = [
    "==",
    ["get", "fictive_height"],
    true,
  ];
  return [
    {
      group: "OUTLINES",
      layer: {
        id: TERRITORIES_FILL,
        type: "fill",
        source: "territoires",
        paint: {
          "fill-color": [
            "case",
            ["get", "business"],
            "#6b7280",
            [">", ["get", "pending"], 0],
            "#f59e0b",
            "#3b82f6",
          ],
          // Vue large : les territoires où il reste à faire ; de près, les bâtiments prennent le relais
          "fill-opacity": [
            "step",
            ["zoom"],
            pendingOnly
              ? ["case", [">", ["get", "pending"], 0], 0.4, 0.05]
              : 0.3,
            minZoom,
            0.05,
          ],
        },
      },
    },
    {
      group: "BUILDINGS",
      filter: ["!=", category, "UNKNOWN"],
      layer: {
        id: BUILDINGS_FILL,
        type: "fill",
        ...buildings,
        paint: {
          "fill-color": colors,
          "fill-opacity": pendingFirst(reliabilityOpacity, 0.1),
        },
      },
    },
    {
      group: "BUILDINGS",
      filter: ["==", category, "UNKNOWN"],
      layer: {
        id: BUILDINGS_HATCH,
        type: "fill",
        ...buildings,
        paint: {
          "fill-pattern": HATCH_IMAGE,
          "fill-opacity": pendingFirst(1, 0.15),
        },
      },
    },
    {
      group: "BUILDINGS",
      filter: ["has", "building"],
      layer: {
        id: "constructions-trait",
        type: "line",
        source: "batiments",
        "source-layer": "constructions",
        minzoom: 17,
        paint: {
          "line-color": "#111827",
          "line-width": 0.7,
          "line-opacity": pendingFirst(0.6, 0.15),
        },
      },
    },
    {
      group: "BUILDINGS",
      filter: ["!", uncertain],
      layer: {
        id: "batiments-trait",
        type: "line",
        ...buildings,
        paint: {
          "line-color": colors,
          "line-width": lineWidth,
          "line-opacity": pendingFirst(1, 0.2),
        },
      },
    },
    {
      group: "BUILDINGS",
      filter: uncertain,
      layer: {
        id: "batiments-pointilles",
        type: "line",
        ...buildings,
        paint: {
          "line-color": colors,
          "line-width": ["max", 2, lineWidth],
          "line-dasharray": [2, 1.5],
          "line-opacity": pendingFirst(1, 0.2),
        },
      },
    },
    {
      group: "BLOCKS",
      layer: {
        id: "pates-trait",
        type: "line",
        source: "pates",
        // De loin, ils se confondraient avec les territoires
        minzoom: minZoom,
        paint: {
          "line-color": "#9333ea",
          "line-width": 1.5,
          "line-dasharray": [3, 2],
        },
      },
    },
    volumes(
      "relief-connu",
      ["all", ["!", supposed], ["!=", category, "UNKNOWN"]],
      {
        "fill-extrusion-color": pendingOnly
          ? ["case", isPending, reliefColor, PALE]
          : reliefColor,
      }
    ),
    volumes(
      "relief-inconnu",
      ["all", ["!", supposed], ["==", category, "UNKNOWN"]],
      {
        "fill-extrusion-pattern": HATCH_IMAGE,
        "fill-extrusion-opacity": pendingOnly ? 0.3 : 1,
      }
    ),
    volumes("relief-suppose", supposed, {
      "fill-extrusion-pattern": [
        "concat",
        STRIPES,
        pendingOnly ? ["case", isPending, category, ""] : category,
      ],
    }),
    {
      group: "BUILDINGS",
      filter: ["!=", letters, ""],
      layer: {
        id: "batiments-lettre",
        type: "symbol",
        ...buildings,
        minzoom: 15,
        layout: {
          "text-field": letters,
          "text-font": MAP_FONT,
          "text-size": 13,
        },
        paint: {
          "text-color": "#111827",
          "text-halo-color": "#ffffff",
          "text-halo-width": 1.5,
        },
      },
    },
    {
      layer: {
        id: "territoire-masque",
        type: "fill",
        source: "masque",
        paint: {
          "fill-color": "#ffffff",
          "fill-opacity": 0.6,
          // Sans lissage : pas de trait entre les tuiles
          "fill-antialias": false,
        },
      },
    },
    {
      group: "OUTLINES",
      layer: {
        id: "territoires-trait",
        type: "line",
        source: "territoires",
        paint: {
          "line-color": ["case", ["get", "business"], "#4b5563", OUTLINE_COLOR],
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            11,
            territoryFirst(2.5, 0.6, 0.6),
            15,
            territoryFirst(5, 2, 2.5),
          ],
          "line-opacity": territoryFirst(1, 0.35, 1),
        },
      },
    },
    {
      group: "NAMES",
      layer: {
        id: "territoires-nom",
        type: "symbol",
        source: "noms",
        minzoom: 12,
        layout: {
          "text-field": [
            "step",
            ["zoom"],
            [
              "case",
              [">", ["get", "pending"], 0],
              [
                "concat",
                ["get", "name"],
                "\n",
                ["get", "pending"],
                " à traiter",
              ],
              ["get", "name"],
            ],
            minZoom,
            ["get", "name"],
          ],
          "text-font": MAP_FONT,
          "text-size": ["interpolate", ["linear"], ["zoom"], 12, 10, 16, 15],
        },
        paint: {
          "text-color": "#1e3a8a",
          "text-opacity": territoryFirst(1, 0.45, 1),
          "text-halo-color": "#ffffff",
          "text-halo-width": 2,
        },
      },
    },
  ];
}

/** Contour du bâtiment choisi, au-dessus de tout et insensible aux filtres. */
export const SELECTED_LAYER = "batiment-choisi";
export const selectedFilter = (id: string | null): FilterSpecification => [
  "==",
  ["get", "id"],
  id ?? "",
];

const insight = (name: string): FilterSpecification => [
  "in",
  name,
  ["coalesce", ["get", "insights"], ""],
];

/** Filtre d'une couche de bâtiments : le sien, les états montrés par la légende et le filtre de la page. */
export function buildingFilter(
  own: FilterSpecification,
  shown: readonly HousingMapCategory[],
  filter: HousingFilter
): FilterSpecification {
  const conditions: unknown[] = [
    own,
    ["in", category, ["literal", [...shown]]],
  ];
  if (filter === "REVIEW") conditions.push(["==", category, "REVIEW"]);
  else if (filter !== "ALL") conditions.push(insight(filter));
  return ["all", ...conditions] as unknown as FilterSpecification;
}

function features(
  territories: readonly HousingMapTerritory[],
  geometry: (territory: HousingMapTerritory) => Feature["geometry"]
): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: territories.map((territory) => ({
      type: "Feature",
      properties: {
        id: territory.id,
        name: territory.name,
        business: territory.business,
        pending: territory.pending,
      },
      geometry: geometry(territory),
    })),
  };
}

/** Voile posé sur tout ce qui est hors d'un territoire ; vide sans territoire. */
export function territoryMask(
  territory: HousingMapTerritory | null
): FeatureCollection {
  if (!territory) return { type: "FeatureCollection", features: [] };
  const { geometry } = territory;
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const world = [
    [-180, -85],
    [180, -85],
    [180, 85],
    [-180, 85],
    [-180, -85],
  ];
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "MultiPolygon",
          coordinates: [
            // Percé des contours du territoire, dont les trous sont voilés à leur tour
            [world, ...polygons.map(([outer]) => outer)],
            ...polygons.flatMap(([, ...holes]) => holes.map((hole) => [hole])),
          ],
        },
      },
    ],
  };
}

/** Sources de TMS qui suivent l'estimation, en GeoJSON. */
export function housingGeoJson(
  territories: readonly HousingMapTerritory[]
): Record<"territoires" | "pates" | "noms", FeatureCollection> {
  return {
    territoires: features(territories, ({ geometry }) => geometry),
    pates: features(territories, ({ blocks }) => blocks),
    noms: features(territories, ({ label }) => ({
      type: "Point",
      coordinates: label,
    })),
  };
}

/** Adresse des tuiles d'une version de l'estimation. */
export const tileUrl = (version: string) =>
  `${TILE_PROTOCOL}://{z}/{x}/{y}?version=${encodeURIComponent(version)}`;

/** Adresse de l'API pour une tuile demandée par MapLibre. */
export const tileApiUrl = (url: string) =>
  url.replace(`${TILE_PROTOCOL}://`, "/api/logements/carte/tuiles/");

/**
 * Fond IGN (plan et photographies, un seul visible à la fois) et couches de TMS. Sans plan (injoignable), les
 * photographies restent possibles.
 */
export function housingMapStyle(
  plan: StyleSpecification | null,
  themes: readonly PlanTheme[],
  data: HousingMapData
): StyleSpecification {
  const base = planOrBlank(plan, themes);
  return {
    ...base,
    sources: {
      ...base.sources,
      [PHOTOS]: {
        type: "raster",
        tiles: [PHOTOS_URL],
        tileSize: 256,
        maxzoom: 19,
      },
      batiments: {
        type: "vector",
        tiles: [tileUrl(data.version)],
        minzoom: data.minZoom,
        maxzoom: data.maxZoom,
      },
      ...Object.fromEntries(
        Object.entries(housingGeoJson(data.territories)).map(
          ([id, content]) => [id, { type: "geojson" as const, data: content }]
        )
      ),
      masque: { type: "geojson", data: territoryMask(null) },
    },
    layers: [
      {
        id: PHOTOS,
        type: "raster",
        source: PHOTOS,
        layout: { visibility: "none" },
      },
      ...base.layers,
      ...housingLayers(data.minZoom).map(
        ({ layer, filter }) =>
          (filter ? { ...layer, filter } : layer) as LayerSpecification
      ),
      {
        id: SELECTED_LAYER,
        type: "line",
        source: "batiments",
        "source-layer": "batiments",
        filter: selectedFilter(null),
        paint: { "line-color": "#111827", "line-width": 3 },
      },
    ],
  };
}

/**
 * Couches du fond à montrer ou cacher. Sur les photographies, les noms de rue du plan restent : on ne se repère pas
 * sans eux.
 */
export function backgroundVisibility(
  style: StyleSpecification,
  background: HousingMapBackground
): { id: string; visible: boolean }[] {
  return style.layers
    .filter(
      (layer) =>
        layer.id === PHOTOS || ("source" in layer && layer.source in PLAN)
    )
    .map((layer) => ({
      id: layer.id,
      visible:
        layer.id === PHOTOS
          ? background === "PHOTOS"
          : layer.layout?.visibility !== "none" &&
            (background === "PLAN" ||
              ("source-layer" in layer &&
                layer["source-layer"] === STREET_NAMES_SOURCE)),
    }));
}
const PLAN = { plan_ign: true };

/** Emprise d'une géométrie de territoire. */
export function boundsOf(geometry: HousingMapTerritory["geometry"]): MapBounds {
  const points = (
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates
  ).flatMap((polygon) => polygon[0]);
  return boundsOfPoints(points);
}

export function boundsOfPoints(points: number[][]): MapBounds {
  return points.reduce<MapBounds>(
    ([west, south, east, north], [x, y]) => [
      Math.min(west, x),
      Math.min(south, y),
      Math.max(east, x),
      Math.max(north, y),
    ],
    [Infinity, Infinity, -Infinity, -Infinity]
  );
}

/** Motif des bâtiments au nombre inconnu : hachures grises sur fond clair, 8 pixels de côté. */
export function hatchImage() {
  const size = 8;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const stroke = (x + y) % size < 2;
      data.set(
        stroke ? [75, 85, 99, 230] : [229, 231, 235, 130],
        (y * size + x) * 4
      );
    }
  return { width: size, height: size, data };
}

/** Motif d'une hauteur supposée, dans la vue en relief : rayures de la couleur de l'état, pâles si estompé. */
export function stripesImage(id: string) {
  if (!id.startsWith(STRIPES)) return null;
  const state = HOUSING_MAP_CATEGORIES[
    id.slice(STRIPES.length) as HousingMapCategory
  ] as { color: string } | undefined;
  return stripes(state?.color ?? "#d1d5db");
}

/** Rayures horizontales de cette couleur sur fond blanc, 8 pixels de côté. */
export function stripes(color: string) {
  const size = 8;
  const rgba = (color: string) => [
    ...[1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16)),
    255,
  ];
  const stroke = rgba(color);
  const gap = rgba("#ffffff");
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      data.set(y < size / 2 ? stroke : gap, (y * size + x) * 4);
  return { width: size, height: size, data };
}

const meters = (value: number) =>
  Math.max(1, Math.round(value)).toLocaleString("fr-FR");

/** Hauteur d'un bâtiment, en mots ; les hauteurs supposées ne servent qu'à défaut de mesure. */
export function heightLabel(
  constructions: readonly { height: number | null; fictiveHeight: boolean }[]
): string {
  const known = constructions.filter(({ height }) => height != null);
  const measured = known.filter(({ fictiveHeight }) => !fictiveHeight);
  const heights = (measured.length > 0 ? measured : known).map(
    ({ height }) => height as number
  );
  if (heights.length === 0) return "Hauteur inconnue";
  const [low, high] = [
    meters(Math.min(...heights)),
    meters(Math.max(...heights)),
  ];
  const range = low === high ? `${high} m` : `de ${low} à ${high} m`;
  return measured.length > 0
    ? `Hauteur : environ ${range}`.replace("environ de", "de")
    : `Hauteur supposée : ${range}, faute de mesure`;
}

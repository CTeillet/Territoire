import type { MultiPolygon, Polygon } from "geojson";
import type { HousingReliability } from "@/models/housing";

/** État d'un bâtiment sur la carte, un seul par bâtiment (cf. HousingMapCategory). */
export type HousingMapCategory =
  | "COUNTED"
  | "CORRECTED"
  | "PROPOSAL"
  | "TO_DISTRIBUTE"
  | "CONTRADICTION"
  | "REVIEW"
  | "UNKNOWN"
  | "NONE"
  | "OUTSIDE";

export interface HousingMapTerritory {
  id: string;
  name: string;
  city: string;
  business: boolean;
  /** Bâtiments qui attendent une décision. */
  pending: number;
  /** Où écrire le nom : longitude, latitude. */
  label: [number, number];
  geometry: Polygon | MultiPolygon;
  blocks: Polygon | MultiPolygon;
}

/** Bâtiment qui attend une décision. */
export interface HousingMapPending extends HousingMapSelection {
  /** Territoires concernés : plusieurs s'il est partagé. */
  territories: string[];
  bounds: MapBounds;
}

/** Ce qu'il faut pour ouvrir la carte (cf. HousingMapDto). */
export interface HousingMapData {
  version: string;
  minZoom: number;
  maxZoom: number;
  counts: Partial<Record<HousingMapCategory, number>>;
  pending: HousingMapPending[];
  territories: HousingMapTerritory[];
}

/** Ouest, sud, est, nord. */
export type MapBounds = [number, number, number, number];

export interface HousingMapCamera {
  /** Longitude, latitude. */
  center: [number, number];
  zoom: number;
  /** Inclinaison et orientation de la vue en relief, en degrés. */
  pitch?: number;
  bearing?: number;
}

/** Bâtiment à situer (cf. HousingMapPlaceDto). */
export interface HousingMapPlace {
  buildingId: string;
  /** Adresse trouvée par la recherche. */
  label: string | null;
  category: HousingMapCategory;
  reliability: HousingReliability | null;
  bounds: MapBounds;
}

/** Bâtiment choisi sur la carte ou dans la recherche. */
export interface HousingMapSelection {
  id: string;
  category: HousingMapCategory;
  reliability: HousingReliability | null;
}

/**
 * États dans l'ordre de la légende. La couleur n'est jamais le seul repère : une lettre pour ceux qui attendent une
 * décision, des hachures pour l'inconnu, un trait épais pour ce qui est corrigé à la main.
 */
export const HOUSING_MAP_CATEGORIES: Record<
  HousingMapCategory,
  {
    label: string;
    color: string;
    /** Seulement pour ceux qui attendent une décision (cf. HousingMapCategory.isPending). */
    letter?: string;
  }
> = {
  COUNTED: { label: "Compté", color: "#16a34a" },
  CORRECTED: { label: "Corrigé à la main", color: "#15803d" },
  PROPOSAL: { label: "Proposition à valider", color: "#0284c7", letter: "P" },
  TO_DISTRIBUTE: {
    label: "À répartir ou débord",
    color: "#f59e0b",
    letter: "R",
  },
  CONTRADICTION: { label: "Contradiction", color: "#dc2626", letter: "C" },
  REVIEW: { label: "Correction à revoir", color: "#7c3aed", letter: "V" },
  UNKNOWN: { label: "Nombre inconnu", color: "#6b7280" },
  NONE: { label: "Sans logement", color: "#9ca3af" },
  OUTSIDE: {
    label: "Hors territoire ou zone d'activités",
    color: "#9ca3af",
  },
};

export const PENDING_CATEGORIES = (
  Object.keys(HOUSING_MAP_CATEGORIES) as HousingMapCategory[]
).filter((category) => HOUSING_MAP_CATEGORIES[category].letter);

export type HousingMapLayer = "OUTLINES" | "BUILDINGS" | "BLOCKS" | "NAMES";

export const HOUSING_MAP_LAYERS: Record<HousingMapLayer, string> = {
  OUTLINES: "Contours des territoires",
  BUILDINGS: "Bâtiments",
  BLOCKS: "Limites des pâtés",
  NAMES: "Noms des territoires",
};

export type HousingMapBackground = "PLAN" | "PHOTOS";

export const HOUSING_MAP_BACKGROUNDS: Record<HousingMapBackground, string> = {
  PLAN: "Plan IGN",
  PHOTOS: "Photos aériennes",
};

/**
 * Où en est l'utilisateur sur la carte des bâtiments : elle se rouvre telle qu'il l'a laissée au retour d'une fiche.
 * Propre à l'onglet du navigateur, comme la liste (cf. housing-review.ts).
 */
import {
  HOUSING_MAP_CATEGORIES,
  HOUSING_MAP_LAYERS,
  HousingMapBackground,
  HousingMapCamera,
  HousingMapCategory,
  HousingMapLayer,
} from "@/models/housing-map";

const STORAGE_KEY = "housing-map";

export interface HousingMapState {
  camera: HousingMapCamera | null;
  background: HousingMapBackground;
  layers: HousingMapLayer[];
  categories: HousingMapCategory[];
  /** Mode « À traiter ». */
  pendingOnly: boolean;
  /** Vue en relief. */
  relief: boolean;
  /** Territoire mis en évidence. */
  territoryId: string | null;
  /** Bâtiment choisi. */
  buildingId: string | null;
  /** null : selon la largeur de l'écran. */
  legend: boolean | null;
  expanded: boolean;
}

const LAYERS = Object.keys(HOUSING_MAP_LAYERS) as HousingMapLayer[];
const CATEGORIES = Object.keys(HOUSING_MAP_CATEGORIES) as HousingMapCategory[];

export function readHousingMapState(): HousingMapState {
  const initial: HousingMapState = {
    camera: null,
    background: "PLAN",
    layers: LAYERS,
    categories: CATEGORIES,
    pendingOnly: false,
    relief: false,
    territoryId: null,
    buildingId: null,
    legend: null,
    expanded: false,
  };
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null");
    return { ...initial, ...stored };
  } catch {
    return initial;
  }
}

export function saveHousingMapState(state: HousingMapState) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Stockage plein ou refusé : la carte se rouvrira sur l'ensemble des territoires
  }
}

/** Ce que la carte doit montrer en s'ouvrant, demandé par une fiche. */
export interface HousingMapTarget {
  buildingId: string | null;
  territoryId: string | null;
}

export const housingMapUrl = (
  target: { batiment: string } | { territoire: string }
) => `/territoires/logements?${new URLSearchParams(target)}`;

/** null si l'adresse ne demande rien. */
export function housingMapTarget(
  params: Pick<URLSearchParams, "get">
): HousingMapTarget | null {
  const buildingId = params.get("batiment");
  const territoryId = params.get("territoire");
  return buildingId || territoryId ? { buildingId, territoryId } : null;
}

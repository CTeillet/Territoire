import { Tone } from "@/components/shared/tones";

/** Ce que vaut le nombre de logements d'un territoire (cf. HousingStatus). */
export type HousingStatus =
  "COMPLETE" | "PARTIAL" | "TO_DISTRIBUTE" | "UNKNOWN" | "EXCLUDED";

export type HousingReliability = "HIGH" | "MEDIUM" | "LOW";

/** Logements d'un territoire (cf. TerritoryHousingDto). */
export interface TerritoryHousing {
  territoryId: string;
  status: HousingStatus;
  reliability: HousingReliability | null;
  /** Logements comptés avec certitude ; null si inconnu ou hors de l'estimation. */
  housingCount: number | null;
  /** Résidences à cheval sur plusieurs territoires, et leur total (dont une partie seulement est ici). */
  sharedBuildings: number;
  sharedHousing: number;
  overflowBuildings: number;
  overflowHousing: number;
  unknownBuildings: number;
  unknownToCheck: number;
  zeroBuildings: number;
}

export interface HousingOverview {
  enabled: boolean;
  /** null si aucune donnée n'est chargée et active. */
  source: {
    name: string;
    vintage: string;
    licence: string;
    loadedAt: string;
  } | null;
  computedAt: string | null;
  coveragePercent: number | null;
  nearbyMeters: number | null;
  territories: TerritoryHousing[];
}

export type HousingPlacement =
  "ASSIGNED" | "OVERFLOW" | "SHARED" | "NEARBY" | "BUSINESS" | "FAR";

/** Groupe de bâtiments de la BDNB et territoires concernés (cf. HousingGroupDto). */
export interface HousingGroup {
  id: string;
  addresses: string[];
  /** null : inconnu, à distinguer de 0. */
  housingCount: number | null;
  landRecord: boolean;
  usage: string | null;
  fictiveGeometry: boolean;
  area: number;
  placement: HousingPlacement;
  territories: {
    id: string;
    name: string;
    city: string;
    business: boolean;
    coveragePercent: number;
    distanceMeters: number;
  }[];
}

export interface HousingControl {
  overview: HousingOverview;
  shared: HousingGroup[];
  overflow: HousingGroup[];
  nearby: HousingGroup[];
  business: HousingGroup[];
}

export interface HousingFarPage {
  total: number;
  totalHousing: number;
  page: number;
  pageSize: number;
  groups: HousingGroup[];
}

export interface HousingSettings {
  enabled: boolean;
  coveragePercent: number;
  nearbyMeters: number;
}

/** Mention affichée à côté du nombre ; aucune pour une estimation complète. */
export const HOUSING_STATUS: Record<
  HousingStatus,
  { label: string; tone: Tone } | null
> = {
  COMPLETE: null,
  PARTIAL: { label: "Partiel", tone: "neutral" },
  TO_DISTRIBUTE: { label: "À répartir", tone: "warning" },
  UNKNOWN: { label: "Inconnu", tone: "neutral" },
  EXCLUDED: { label: "Non concerné", tone: "neutral" },
};

export const HOUSING_RELIABILITY: Record<
  HousingReliability,
  { label: string; tone: Tone }
> = {
  HIGH: { label: "Fiabilité élevée", tone: "success" },
  MEDIUM: { label: "Fiabilité moyenne", tone: "info" },
  LOW: { label: "Fiabilité faible", tone: "warning" },
};

/**
 * Nombre à afficher, ou null s'il n'y en a pas : 0 n'est montré que s'il est certain, « au moins 12 » s'écrit ≥ 12.
 */
export function housingCountLabel(housing: TerritoryHousing): string | null {
  const { status, housingCount } = housing;
  if (housingCount === null) return null;
  if (status === "COMPLETE") return housingCount.toLocaleString("fr-FR");
  return housingCount > 0 ? `≥ ${housingCount.toLocaleString("fr-FR")}` : null;
}

/** Tout en un texte (export Excel). */
export function housingText(housing: TerritoryHousing): string {
  return [housingCountLabel(housing), HOUSING_STATUS[housing.status]?.label]
    .filter(Boolean)
    .join(" · ");
}

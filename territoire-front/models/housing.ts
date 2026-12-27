import { Geometry } from "geojson";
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
  /** Résidences à cheval sur plusieurs territoires, et leurs logements restant à répartir. */
  sharedBuildings: number;
  sharedHousing: number;
  overflowBuildings: number;
  overflowHousing: number;
  unknownBuildings: number;
  unknownToCheck: number;
  zeroBuildings: number;
  /** Logements comptés ici grâce à une correction manuelle. */
  correctedHousing: number;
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
  | "ASSIGNED"
  | "OVERFLOW"
  | "SHARED"
  | "NEARBY"
  | "BUSINESS"
  | "FAR"
  | "DISTRIBUTED"
  | "EXCLUDED";

export type HousingCorrectionKind = "TOTAL" | "DISTRIBUTION" | "EXCLUSION";
export type HousingOrigin = "MANUAL" | "OUTLINE" | "IGN" | "ARCEP" | "ENEDIS";
export type HousingReview =
  | "TOTAL_CHANGED"
  | "SHAPE_CHANGED"
  | "TERRITORIES_CHANGED"
  | "TERRITORY_GONE"
  | "SOURCE_CHANGED";

export interface HousingPart {
  territoryId: string;
  territoryName: string;
  housingCount: number;
}

/** Correction manuelle, en vigueur ou ancienne (cf. HousingCorrectionDto). */
export interface HousingCorrection {
  id: string;
  kind: HousingCorrectionKind;
  total: number | null;
  /** Total de la source au moment de la décision. */
  sourceTotal: number | null;
  totalCorrected: boolean;
  parts: HousingPart[];
  outside: number;
  /** null pour une ancienne correction. */
  remainder: number | null;
  reason: string;
  origin: HousingOrigin;
  author: string;
  createdAt: string;
  endedAt: string | null;
  endedBy: string | null;
  endReason: "REPLACED" | "WITHDRAWN" | "MOVED" | null;
  reviews: HousingReview[];
  /** Territoires de la répartition qui ne sont plus en service. */
  gone: string[];
}

/** Ce que les sources apportent à un bâtiment à répartir (cf. HousingInsight). */
export type HousingInsight =
  "PROPOSAL" | "HYPOTHESIS" | "CONTRADICTION" | "UNLOCATED" | "NO_DATA";

/** Ce qu'il faut pour qu'une répartition soit proposée (cf. HousingCondition). */
export type HousingCondition =
  "TOTAL" | "COMPLETE" | "LOCATED" | "OWN" | "PROPOSABLE" | "AGREEMENT";

/** Répartition proposée par une source, à valider à la main. */
export interface HousingHypothesis {
  origin: HousingOrigin;
  vintage: string | null;
  total: number;
  parts: HousingPart[];
  outside: number;
  remainder: number;
  reliability: HousingReliability;
  /** Toutes les conditions sont remplies ; sinon, à consulter seulement. */
  proposal: boolean;
  /** `problems` vide : condition remplie. */
  conditions: { condition: HousingCondition; problems: string[] }[];
}

export type HousingSourceCode = "BDNB" | "IGN" | "ARCEP" | "ENEDIS";

/** Ce que dit une source d'un bâtiment. */
export interface HousingSourceValue {
  source: HousingSourceCode;
  name: string;
  /** null si la source n'est pas chargée. */
  vintage: string | null;
  loadedAt: string | null;
  /** null si elle n'en dit rien. */
  housingCount: number | null;
  /** null pour la BDNB, qui ne donne pas de répartition. */
  reading: {
    total: number | null;
    parts: HousingPart[];
    outside: number;
    unassigned: number;
  } | null;
}

/** Détail par construction et par adresse (cf. HousingBreakdownDto). `place` null : ne peut pas être situé. */
export interface HousingBreakdown {
  constructions: {
    id: string;
    addresses: string[];
    housingCount: number | null;
    place: string | null;
    /** En mètres ; null : inconnue. */
    height: number | null;
    /** Mise par défaut par la BDNB, faute de mesure. */
    fictiveHeight: boolean;
    notes: string[];
  }[];
  addresses: {
    label: string;
    arcep: number | null;
    enedis: number | null;
    place: string | null;
    notes: string[];
    history: { year: string; housingCount: number }[];
  }[];
}

export type HousingSourceState = "ACTIVE" | "OUTDATED" | "LOADED" | "MISSING";

/** Source chargée ou non (cf. HousingSourceStatusDto). */
export interface HousingSourceStatus {
  source: HousingSourceCode;
  name: string;
  state: HousingSourceState;
  vintage: string | null;
  loadedAt: string | null;
  perimeter: string | null;
  records: number | null;
  rejects: number | null;
  /** Millésime d'un import plus récent qui n'est pas activé. */
  pending: string | null;
}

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
  correction: HousingCorrection | null;
  insights: HousingInsight[];
}

/** Tout ce qui permet de décider pour un bâtiment (cf. HousingGroupDetailDto). */
export interface HousingGroupDetail {
  group: HousingGroup;
  geometry: Geometry;
  /** Emprise de chaque construction, par identifiant (cf. breakdown). */
  shapes: Record<string, Geometry>;
  territories: (HousingGroup["territories"][number] & {
    geometry: Geometry;
  })[];
  sources: HousingSourceValue[];
  hypotheses: HousingHypothesis[];
  breakdown: HousingBreakdown;
  history: HousingCorrection[];
}

/** Correction dont le bâtiment n'est plus dans la source, et bâtiments qui lui ressemblent. */
export interface HousingSuspended {
  groupId: string;
  label: string | null;
  correction: HousingCorrection;
  candidates: HousingGroup[];
}

/** Correction à enregistrer (cf. HousingCorrectionRequestDto). */
export interface HousingCorrectionRequest {
  /** Correction en vigueur affichée, pour ne pas écraser celle d'un autre. */
  expectedId: string | null;
  kind: HousingCorrectionKind;
  total: number | null;
  outside: number;
  parts: { territoryId: string; housingCount: number }[];
  reason: string;
  origin: HousingOrigin | null;
}

export interface HousingControl {
  overview: HousingOverview;
  shared: HousingGroup[];
  overflow: HousingGroup[];
  nearby: HousingGroup[];
  business: HousingGroup[];
  corrected: HousingGroup[];
  /** Corrigés, mais changés depuis. */
  review: HousingGroup[];
  suspended: HousingSuspended[];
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
  /** Seuils des catégories du bilan, en % de la référence. */
  verySmallPercent: number;
  smallPercent: number;
  largePercent: number;
  veryLargePercent: number;
  /** Logements voulus par territoire, null sans objectif. */
  target: number | null;
}

export const HOUSING_REVIEW: Record<HousingReview, string> = {
  TOTAL_CHANGED: "Le nombre de logements de la source a changé.",
  SHAPE_CHANGED: "L'emprise du bâtiment a changé.",
  TERRITORIES_CHANGED: "Les territoires touchés ont changé.",
  TERRITORY_GONE:
    "Un territoire de la répartition n'est plus en service : ses logements restent à attribuer.",
  SOURCE_CHANGED:
    "La source de cette répartition en donne maintenant une autre.",
};

export const HOUSING_ORIGIN: Record<HousingOrigin, string> = {
  MANUAL: "Saisie manuelle",
  OUTLINE: "Tracé des territoires",
  IGN: "Constructions (IGN)",
  ARCEP: "Adresses (Arcep)",
  ENEDIS: "Compteurs (Enedis)",
};

/** Une condition se dit autrement selon qu'elle est remplie ou non : « ✗ Aucune contradiction » se lirait mal. */
export const HOUSING_CONDITION: Record<
  HousingCondition,
  { met: string; unmet: string }
> = {
  TOTAL: { met: "Total exact", unmet: "Total différent" },
  COMPLETE: { met: "Source complète", unmet: "Source incomplète" },
  LOCATED: {
    met: "Chaque logement est dans un seul territoire",
    unmet: "Des logements ne sont pas situés avec certitude",
  },
  OWN: {
    met: "Rien de partagé avec un autre bâtiment",
    unmet: "Partage avec un autre bâtiment",
  },
  PROPOSABLE: {
    met: "Source suffisante à elle seule",
    unmet: "Source insuffisante à elle seule",
  },
  AGREEMENT: {
    met: "Aucune contradiction avec une autre source",
    unmet: "Contredite par une autre source",
  },
};

export const HOUSING_SOURCE_STATE: Record<
  HousingSourceState,
  { label: string; tone: Tone }
> = {
  ACTIVE: { label: "Disponible", tone: "success" },
  OUTDATED: { label: "À recharger", tone: "warning" },
  LOADED: { label: "Non activée", tone: "warning" },
  MISSING: { label: "Non chargée", tone: "neutral" },
};

export type HousingFilter =
  "ALL" | "PROPOSAL" | "HYPOTHESIS" | "CONTRADICTION" | "NO_DATA" | "REVIEW";

export const HOUSING_FILTER: Record<HousingFilter, string> = {
  ALL: "Tous les bâtiments",
  PROPOSAL: "Avec proposition",
  HYPOTHESIS: "Avec hypothèse",
  CONTRADICTION: "Avec contradiction",
  NO_DATA: "Sans données complémentaires",
  REVIEW: "Correction à revoir",
};

export const matchesHousingFilter = (
  { insights, correction }: HousingGroup,
  filter: HousingFilter
) => {
  if (filter === "ALL") return true;
  if (filter === "REVIEW") return (correction?.reviews.length ?? 0) > 0;
  return insights.includes(filter);
};

/** « 1 logement », « 1 200 logements ». */
export const housingLabel = (count: number) =>
  `${count.toLocaleString("fr-FR")} ${count > 1 ? "logements" : "logement"}`;

/** Où est le bâtiment par rapport à un territoire : part à l'intérieur, ou distance. */
export const positionText = ({
  coveragePercent,
  distanceMeters,
}: HousingGroup["territories"][number]) => {
  if (coveragePercent > 0) return `${coveragePercent} %`;
  return distanceMeters > 0 ? `à ${distanceMeters} m` : "moins de 1 %";
};

/** Au moins autant de territoires proposés d'office, touchés ou non. */
const MIN_CLOSE = 5;

/**
 * Territoires à montrer d'office pour un bâtiment, l'API les triant du plus au moins concerné : tous ceux qu'il
 * touche, sinon les plus proches. En ville, il y en a une vingtaine à moins de 200 m.
 */
export const closeTerritories = ({ territories }: HousingGroupDetail) =>
  territories.filter(
    (territory, index) => index < MIN_CLOSE || territory.distanceMeters === 0
  );

/** Décision d'une correction ou d'une proposition, en une ligne. */
export function distributionText(distribution: {
  parts: HousingPart[];
  outside: number;
  remainder: number | null;
}): string {
  return [
    ...distribution.parts.map(
      (part) => `${part.housingCount} au territoire ${part.territoryName}`
    ),
    distribution.outside > 0 && `${distribution.outside} hors territoire`,
    distribution.remainder !== null &&
      distribution.remainder > 0 &&
      `${distribution.remainder} à attribuer`,
  ]
    .filter(Boolean)
    .join(", ");
}

export function correctionText(correction: HousingCorrection): string {
  if (correction.kind === "EXCLUSION") return "Exclu de l'estimation";
  if (correction.kind === "TOTAL")
    return `Total corrigé : ${housingLabel(correction.total ?? 0)}`;
  return `${housingLabel(correction.total ?? 0)} : ${distributionText(correction)}`;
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

/** Pâté à ajouter ou à retirer (cf. HousingPreviewRequestDto). */
export type HousingPreviewRequest =
  { coordinates: number[][][] } | { removedBlockId: string };

export type HousingPreviewState =
  "COUNTED" | "TO_DISTRIBUTE" | "OVERFLOW" | "UNKNOWN" | "ZERO" | "SET_ASIDE";

export interface HousingPreviewBuilding {
  id: string;
  housingCount: number | null;
  /** null hors du territoire. */
  before: HousingPreviewState | null;
  after: HousingPreviewState | null;
  sharedWith: string[];
  geometry: Geometry;
}

/** Logements d'un territoire avant et après un changement de pâté (cf. HousingPreviewDto). */
export interface HousingPreview {
  before: TerritoryHousing;
  after: TerritoryHousing;
  city: string;
  /** Des autres territoires de la ville à l'estimation complète ; null s'il n'y en a pas. */
  cityMedian: number | null;
  cityTerritories: number;
  neighbours: {
    id: string;
    name: string;
    before: number | null;
    after: number | null;
  }[];
  /** Seulement ceux dont la situation change. */
  buildings: HousingPreviewBuilding[];
}

export type PreviewGroup =
  "COUNTED" | "TO_DISTRIBUTE" | "OVERFLOW" | "UNKNOWN" | "LEAVING";

export const HOUSING_PREVIEW_COLOR: Record<PreviewGroup, string> = {
  COUNTED: "#16a34a",
  TO_DISTRIBUTE: "#f59e0b",
  OVERFLOW: "#7c3aed",
  UNKNOWN: "#6b7280",
  LEAVING: "#dc2626",
};

/** Ce qu'il faut montrer d'un bâtiment changé ; null sans logement ou écarté par une correction. */
export function previewGroup({
  after,
}: HousingPreviewBuilding): PreviewGroup | null {
  if (after === null) return "LEAVING";
  return after === "ZERO" || after === "SET_ASIDE" ? null : after;
}

import { HousingOverview, HousingSettings, TerritoryHousing } from "./housing";
import { TerritoryType } from "./territory-type";

/** Postes du bilan (cf. HousingBalanceItem) : les six premiers se partagent chaque logement, une seule fois. */
export type HousingBalanceItem =
  | "ASSIGNED"
  | "TO_DISTRIBUTE"
  | "OVERFLOW"
  | "BUSINESS"
  | "OUTSIDE"
  | "EXCLUDED"
  | "ALL"
  | "CORRECTED"
  | "UNKNOWN";

export interface HousingTally {
  buildings: number;
  housing: number;
}

/** Totaux d'une commune, un logement comptant dans celle de son bâtiment. */
export interface CommuneBalance {
  name: string;
  inseeCode: string;
  /** Avant toute correction. */
  sourceHousing: number;
  /** Bâtiments au nombre inconnu qui touchent un territoire. */
  unknownInside: number;
  items: Record<HousingBalanceItem, HousingTally>;
}

export interface TerritoryBalance {
  id: string;
  name: string;
  city: string;
  type: TerritoryType | null;
  housing: TerritoryHousing;
}

/** Bilan des logements (cf. HousingBalanceDto). */
export interface HousingBalance {
  source: NonNullable<HousingOverview["source"]>;
  computedAt: string;
  settings: HousingSettings;
  communes: CommuneBalance[];
  /** Sans les zones d'activités. */
  territories: TerritoryBalance[];
}

/** Ce que l'écran a calculé, à écrire tel quel dans le classeur (cf. HousingBalanceExportDto). */
export interface HousingBalanceExport {
  /** Calcul affiché : l'export est refusé s'il n'est plus le bon. */
  computedAt: string;
  /** Vide pour toutes. */
  commune: string;
  target: number | null;
  smallPercent: number;
  largePercent: number;
  /** Simulation sur toute la commune, et pas seulement les territoires actuels. */
  wholeCommune: boolean;
  filters: { label: string; value: string }[];
  statistics: { label: string; value: number }[];
  territories: {
    id: string;
    /** Catégorie, ou pourquoi il n'est pas classé. */
    ranking: string;
    included: boolean;
    reference: number | null;
  }[];
}

export const HOUSING_BALANCE_ITEM: Record<
  HousingBalanceItem,
  { label: string; help: string }
> = {
  ALL: {
    label: "Logements de référence",
    help: "Tous les bâtiments des communes chargées, corrections comprises.",
  },
  ASSIGNED: {
    label: "Attribués aux territoires",
    help: "Bâtiments comptés dans un territoire.",
  },
  TO_DISTRIBUTE: {
    label: "À répartir",
    help: "Résidences à cheval sur plusieurs territoires, ou reste d'une répartition.",
  },
  OVERFLOW: {
    label: "Débords à vérifier",
    help: "Dans un seul territoire, mais sous le seuil de couverture.",
  },
  BUSINESS: {
    label: "Zones d'activités",
    help: "Bâtiments avec logements dans une zone d'activités seulement.",
  },
  OUTSIDE: {
    label: "Hors territoire",
    help: "Bâtiments dans aucun territoire, proches ou éloignés.",
  },
  EXCLUDED: {
    label: "Exclus à la main",
    help: "Bâtiments volontairement exclus de l'estimation.",
  },
  CORRECTED: {
    label: "Corrigés à la main",
    help: "Déjà comptés dans les autres postes, jamais ajoutés au total.",
  },
  UNKNOWN: {
    label: "Bâtiments au nombre inconnu",
    help: "Bâtiments de 50 m² ou plus qui pourraient être habités.",
  },
};

/** STRICT : territoires complets. WIDE : aussi ceux à qui il ne manque que des nombres inconnus. */
export type BalanceMode = "STRICT" | "WIDE";

/** À quoi un territoire est comparé. */
export type BalanceReference = "CITY" | "TYPE" | "TARGET";

export const BALANCE_REFERENCE: Record<BalanceReference, string> = {
  CITY: "Médiane de la commune",
  TYPE: "Médiane commune et type",
  TARGET: "Objectif personnalisé",
};

export type BalanceCategory =
  | "VERY_SMALL"
  | "SMALL"
  | "BALANCED"
  | "LARGE"
  | "VERY_LARGE"
  /** Sous le seuil, mais des données manquent : rien ne dit qu'il est petit. */
  | "TO_CONFIRM";

/** Du bleu (petit) au rouge (grand), gris au milieu ; hachures quand le nombre n'est pas sûr. */
export const BALANCE_CATEGORY: Record<
  BalanceCategory,
  {
    label: string;
    mark: string;
    /** Sur la carte, dont le fond reste clair. */
    color: string;
  }
> = {
  VERY_SMALL: {
    label: "Très petit",
    mark: "bg-[#1d5fb8] dark:bg-[#5b9bf0]",
    color: "#1d5fb8",
  },
  SMALL: {
    label: "Petit",
    mark: "bg-[#86b3ec] dark:bg-[#35639f]",
    color: "#86b3ec",
  },
  BALANCED: {
    label: "Équilibré",
    mark: "bg-[#bdbdbd] dark:bg-[#6b6b6b]",
    color: "#bdbdbd",
  },
  LARGE: {
    label: "Grand",
    mark: "bg-[#f0968f] dark:bg-[#a04742]",
    color: "#f0968f",
  },
  VERY_LARGE: {
    label: "Très grand",
    mark: "bg-[#c22f33] dark:bg-[#f0706c]",
    color: "#c22f33",
  },
  TO_CONFIRM: {
    label: "À confirmer",
    mark: "bg-[repeating-linear-gradient(45deg,#86b3ec_0_2px,transparent_2px_5px)]",
    // Comme « petit », dont seules les hachures le distinguent : un petit n'est jamais hachuré
    color: "#86b3ec",
  },
};

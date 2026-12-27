/**
 * Statistiques d'équilibre des territoires. Le serveur donne les logements ; le mode, la référence et l'objectif se
 * changent à l'écran, sans nouvelle demande.
 */
import {
  BalanceCategory,
  BalanceMode,
  BalanceReference,
  CommuneBalance,
  HousingBalanceItem,
  HousingTally,
  TerritoryBalance,
} from "@/models/housing-balance";
import { HousingSettings } from "@/models/housing";
import { TerritoryType } from "@/models/territory-type";

/** En dessous, une médiane dépend trop d'un seul territoire. */
export const MIN_REFERENCE = 5;

export type BalanceThresholds = Required<
  Pick<
    HousingSettings,
    "verySmallPercent" | "smallPercent" | "largePercent" | "veryLargePercent"
  >
>;

/** Le nombre est un minimum : il manque au moins un bâtiment. */
export const isMinimum = ({ housing }: TerritoryBalance) =>
  housing.status !== "COMPLETE";

/** Un territoire à qui il manque des logements connus (à répartir, en débord) n'est jamais retenu. */
export const isIncluded = ({ housing }: TerritoryBalance, mode: BalanceMode) =>
  housing.housingCount !== null &&
  (housing.status === "COMPLETE" ||
    (mode === "WIDE" &&
      housing.status === "PARTIAL" &&
      housing.overflowBuildings === 0));

export const countOf = ({ housing }: TerritoryBalance) =>
  housing.housingCount ?? 0;

/** Quantile avec interpolation ; `sorted` par ordre croissant, non vide. */
export function quantile(sorted: number[], part: number) {
  const position = (sorted.length - 1) * part;
  const low = Math.floor(position);
  const high = Math.min(low + 1, sorted.length - 1);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

const sortedCounts = (territories: TerritoryBalance[]) =>
  territories.map(countOf).sort((a, b) => a - b);

export interface BalanceStats {
  mean: number;
  median: number;
  min: number;
  max: number;
  /** Premier et neuvième déciles. */
  low: number;
  high: number;
  firstQuartile: number;
  thirdQuartile: number;
  deviation: number;
  /** Écart type en % de la moyenne, null si elle est nulle. */
  dispersion: number | null;
}

/** null sans territoire. */
export function balanceStats(
  territories: TerritoryBalance[]
): BalanceStats | null {
  if (territories.length === 0) return null;
  const counts = sortedCounts(territories);
  const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
  const deviation = Math.sqrt(
    counts.reduce((sum, count) => sum + (count - mean) ** 2, 0) / counts.length
  );
  return {
    mean,
    median: quantile(counts, 0.5),
    min: counts[0],
    max: counts[counts.length - 1],
    low: quantile(counts, 0.1),
    high: quantile(counts, 0.9),
    firstQuartile: quantile(counts, 0.25),
    thirdQuartile: quantile(counts, 0.75),
    deviation,
    dispersion: mean > 0 ? (100 * deviation) / mean : null,
  };
}

/** Pourquoi un territoire n'est pas classé. */
export type BalanceGap =
  "TO_DISTRIBUTE" | "OVERFLOW" | "UNKNOWN" | "NO_DATA" | "NO_REFERENCE";

export const BALANCE_GAP: Record<BalanceGap, string> = {
  TO_DISTRIBUTE: "Résidence à répartir",
  OVERFLOW: "Débord à vérifier",
  UNKNOWN: "Nombres inconnus",
  NO_DATA: "Aucune donnée",
  NO_REFERENCE: "Trop peu de territoires à comparer",
};

export interface RankedTerritory {
  territory: TerritoryBalance;
  included: boolean;
  /** null si non classé ; `gap` dit alors pourquoi. */
  category: BalanceCategory | null;
  gap: BalanceGap | null;
  /** Logements auxquels il est comparé. */
  reference: number | null;
  /** Part de la référence, en %. */
  percent: number | null;
}

const gapOf = ({ housing }: TerritoryBalance): BalanceGap => {
  if (housing.status === "TO_DISTRIBUTE") return "TO_DISTRIBUTE";
  if (housing.status === "PARTIAL")
    return housing.overflowBuildings > 0 ? "OVERFLOW" : "UNKNOWN";
  return "NO_DATA";
};

/** Les bornes 80 et 120 % sont équilibrées, 50 % est petit, 150 % est grand. */
function categoryOf(
  territory: TerritoryBalance,
  reference: number,
  limits: BalanceThresholds
): BalanceCategory {
  // Sans division : un territoire exactement au seuil n'en sort pas par arrondi
  const share = 100 * countOf(territory);
  if (share < limits.smallPercent * reference) {
    if (isMinimum(territory)) return "TO_CONFIRM";
    return share < limits.verySmallPercent * reference ? "VERY_SMALL" : "SMALL";
  }
  if (share <= limits.largePercent * reference) return "BALANCED";
  return share <= limits.veryLargePercent * reference ? "LARGE" : "VERY_LARGE";
}

/**
 * Compare chaque territoire à sa référence. Les médianes portent sur tous les territoires retenus de la commune, quel
 * que soit le filtre affiché ; avec trop peu de territoires du même type, c'est celle de la commune.
 */
export function rankTerritories(
  territories: TerritoryBalance[],
  mode: BalanceMode,
  reference: BalanceReference,
  target: number | null,
  limits: BalanceThresholds
): RankedTerritory[] {
  const groups = new Map<string, TerritoryBalance[]>();
  const add = (key: string, territory: TerritoryBalance) =>
    groups.set(key, [...(groups.get(key) ?? []), territory]);
  const typeKey = ({ city, type }: TerritoryBalance) => `${city}\n${type}`;
  for (const territory of territories) {
    if (!isIncluded(territory, mode)) continue;
    add(territory.city, territory);
    if (territory.type) add(typeKey(territory), territory);
  }
  const medians = new Map<string, number | null>();
  for (const [key, group] of groups)
    medians.set(
      key,
      group.length >= MIN_REFERENCE ? quantile(sortedCounts(group), 0.5) : null
    );
  const referenceOf = (territory: TerritoryBalance) => {
    if (reference === "TARGET") return target;
    const city = medians.get(territory.city) ?? null;
    return reference === "TYPE"
      ? (medians.get(typeKey(territory)) ?? city)
      : city;
  };

  return territories.map((territory) => {
    const none = { territory, category: null, reference: null, percent: null };
    if (!isIncluded(territory, mode))
      return { ...none, included: false, gap: gapOf(territory) };
    const value = referenceOf(territory);
    if (!value) return { ...none, included: true, gap: "NO_REFERENCE" };
    return {
      territory,
      included: true,
      category: categoryOf(territory, value, limits),
      gap: null,
      reference: value,
      percent: (100 * countOf(territory)) / value,
    };
  });
}

export interface HistogramBin {
  from: number;
  /** Exclu ; null pour la dernière tranche, ouverte. */
  to: number | null;
  territories: TerritoryBalance[];
}

const BIN_WIDTHS = [5, 10, 20, 25, 50, 100, 200, 500];
const MAX_BINS = 11;

/** Tranches de même largeur, la dernière regroupant les quelques territoires bien plus grands que les autres. */
export function histogram(territories: TerritoryBalance[]): HistogramBin[] {
  if (territories.length === 0) return [];
  const counts = sortedCounts(territories);
  const end = quantile(counts, 0.95);
  const width =
    BIN_WIDTHS.find((value) => end / value < MAX_BINS - 1) ??
    BIN_WIDTHS[BIN_WIDTHS.length - 1];
  const last = Math.min(
    MAX_BINS - 1,
    Math.floor(counts[counts.length - 1] / width)
  );
  const bins: HistogramBin[] = Array.from({ length: last + 1 }, (_, index) => ({
    from: index * width,
    to: index === last ? null : (index + 1) * width,
    territories: [],
  }));
  for (const territory of territories)
    bins[
      Math.min(last, Math.floor(countOf(territory) / width))
    ].territories.push(territory);
  return bins;
}

const NO_TALLY: HousingTally = { buildings: 0, housing: 0 };

/** Somme de plusieurs communes : chaque bâtiment n'est que dans une. */
export function sumCommunes(communes: CommuneBalance[]) {
  const tally = (item: HousingBalanceItem) =>
    communes.reduce(
      (sum, { items }) => ({
        buildings: sum.buildings + items[item].buildings,
        housing: sum.housing + items[item].housing,
      }),
      NO_TALLY
    );
  const perimeter =
    tally("ASSIGNED").housing +
    tally("TO_DISTRIBUTE").housing +
    tally("OVERFLOW").housing;
  return {
    tally,
    sourceHousing: communes.reduce((sum, c) => sum + c.sourceHousing, 0),
    unknownInside: communes.reduce((sum, c) => sum + c.unknownInside, 0),
    /** Part attribuée des logements qui touchent un territoire, en % ; null s'il n'y en a pas. */
    coverage:
      perimeter > 0 ? (100 * tally("ASSIGNED").housing) / perimeter : null,
  };
}

/** Logements à répartir entre des territoires : ceux des territoires actuels, ou de toute la commune. */
export type BalancePerimeter = "TERRITORIES" | "COMMUNE";

export interface SimulatedCommune {
  name: string;
  housing: number;
  /** Des bâtiments au nombre inconnu s'y trouvent : le nombre et ce qui en découle sont des minimums. */
  minimum: boolean;
  current: number;
  /** Territoires qu'il faudrait à l'objectif, puis au plus grand et au plus petit nombre encore équilibrés. */
  needed: number;
  low: number;
  high: number;
}

/**
 * Nombre de territoires qu'il faudrait dans chaque commune pour un objectif de logements. Les zones d'activités et les
 * bâtiments exclus n'en font pas partie.
 */
export function simulateCommunes(
  communes: CommuneBalance[],
  territories: TerritoryBalance[],
  target: number,
  perimeter: BalancePerimeter,
  limits: Pick<BalanceThresholds, "smallPercent" | "largePercent">
): SimulatedCommune[] {
  const whole = perimeter === "COMMUNE";
  const items: HousingBalanceItem[] = [
    "ASSIGNED",
    "TO_DISTRIBUTE",
    "OVERFLOW",
    ...(whole ? (["OUTSIDE"] as const) : []),
  ];
  return communes
    .map((commune) => {
      const housing = items.reduce(
        (sum, item) => sum + commune.items[item].housing,
        0
      );
      const territoriesOf = (percent: number) =>
        Math.ceil((100 * housing) / (percent * target));
      return {
        name: commune.name,
        housing,
        minimum:
          (whole ? commune.items.UNKNOWN.buildings : commune.unknownInside) > 0,
        current: territories.filter(({ city }) => city === commune.name).length,
        needed: territoriesOf(100),
        low: territoriesOf(limits.largePercent),
        high: territoriesOf(limits.smallPercent),
      };
    })
    .filter(({ housing, current }) => housing > 0 || current > 0);
}

/** Total des communes : chacune garde ses propres territoires, donc ses arrondis. */
export const sumSimulation = (rows: SimulatedCommune[]): SimulatedCommune =>
  rows.reduce(
    (sum, row) => ({
      ...sum,
      housing: sum.housing + row.housing,
      minimum: sum.minimum || row.minimum,
      current: sum.current + row.current,
      needed: sum.needed + row.needed,
      low: sum.low + row.low,
      high: sum.high + row.high,
    }),
    {
      name: "Total",
      housing: 0,
      minimum: false,
      current: 0,
      needed: 0,
      low: 0,
      high: 0,
    }
  );

/** Ce qui est affiché du bilan : filtres et liste ouverte. */
export interface BalanceState {
  /** Vide pour toutes. */
  city: string;
  type: TerritoryType | "";
  mode: BalanceMode;
  reference: BalanceReference;
  /** null : celui des réglages. */
  target: number | null;
  /** Logements retenus par la simulation. */
  perimeter: BalancePerimeter;
  /** Territoire choisi sur la carte des écarts. */
  selected: string | null;
  /** Liste ouverte, ex. « poste-OUTSIDE » ; null si aucune. */
  list: string | null;
  search: string;
  page: number;
}

export const INITIAL_BALANCE: BalanceState = {
  city: "",
  type: "",
  mode: "WIDE",
  reference: "CITY",
  target: null,
  perimeter: "TERRITORIES",
  selected: null,
  list: null,
  search: "",
  page: 0,
};

export const BALANCE_VIEW = "bilan";
const STORAGE_KEY = "housing-balance";
const MAX_TARGET = 10000;

export function parseTarget(value: string | null) {
  const target = Number(value);
  return Number.isInteger(target) && target >= 1 && target <= MAX_TARGET
    ? target
    : null;
}

const pick = <T extends string>(value: string | null, known: T[], other: T) =>
  known.includes(value as T) ? (value as T) : other;

export function parseBalance(params: Pick<URLSearchParams, "get">) {
  const state: BalanceState = {
    city: params.get("commune") ?? "",
    type: pick<TerritoryType | "">(
      params.get("type"),
      Object.values(TerritoryType),
      ""
    ),
    mode: pick<BalanceMode>(params.get("mode"), ["STRICT", "WIDE"], "WIDE"),
    reference: pick<BalanceReference>(
      params.get("reference"),
      ["CITY", "TYPE", "TARGET"],
      "CITY"
    ),
    target: parseTarget(params.get("objectif")),
    perimeter: pick<BalancePerimeter>(
      params.get("perimetre"),
      ["TERRITORIES", "COMMUNE"],
      "TERRITORIES"
    ),
    selected: params.get("choisi"),
    list: params.get("liste"),
    search: params.get("recherche") ?? "",
    page: Math.max(0, Math.trunc(Number(params.get("page")) || 0)),
  };
  return state;
}

/** Adresse qui rouvre le bilan tel quel ; ce qui a sa valeur de départ n'y est pas. */
export function balanceQuery(state: BalanceState) {
  const query = new URLSearchParams({ vue: BALANCE_VIEW });
  const add = (name: string, value: string | number | null, initial: unknown) =>
    value !== null && value !== initial && query.set(name, String(value));
  add("commune", state.city, "");
  add("type", state.type, "");
  add("mode", state.mode, INITIAL_BALANCE.mode);
  add("reference", state.reference, INITIAL_BALANCE.reference);
  add("objectif", state.target, null);
  add("perimetre", state.perimeter, INITIAL_BALANCE.perimeter);
  add("choisi", state.selected, null);
  add("liste", state.list, null);
  add("recherche", state.search, "");
  add("page", state.page, 0);
  return query.toString();
}

/** L'adresse, ou à défaut le dernier bilan affiché dans cet onglet du navigateur. */
export function readBalance(
  params: Pick<URLSearchParams, "get">
): BalanceState {
  if (params.get("vue") === BALANCE_VIEW) return parseBalance(params);
  try {
    return parseBalance(
      new URLSearchParams(sessionStorage.getItem(STORAGE_KEY) ?? "")
    );
  } catch {
    return INITIAL_BALANCE;
  }
}

export function saveBalance(state: BalanceState) {
  const query = balanceQuery(state);
  window.history.replaceState(null, "", `${window.location.pathname}?${query}`);
  try {
    sessionStorage.setItem(STORAGE_KEY, query);
  } catch {
    // Stockage plein ou refusé : l'adresse suffit pour revenir en arrière
  }
}

import {
  countOf,
  HistogramBin,
  isMinimum,
  quantile,
  RankedTerritory,
} from "@/lib/housing-balance";
import {
  BALANCE_CATEGORY,
  BalanceCategory,
  HousingBalanceItem,
} from "@/models/housing-balance";
import { TerritoryType, TYPE_TRANSLATIONS } from "@/models/territory-type";

/**
 * Listes ouvertes par les chiffres et les graphiques du bilan. Chacune a un nom court, gardé dans l'adresse : la liste
 * se rouvre au retour d'une fiche.
 */
export type Landmark = "all" | "min" | "max" | "q1" | "q3";

export const balanceList = {
  item: (item: HousingBalanceItem) => `poste-${item}`,
  category: (category: BalanceCategory | "NONE") => `categorie-${category}`,
  bin: (from: number) => `tranche-${from}`,
  landmark: (landmark: Landmark) => `repere-${landmark}`,
  group: (city: string, type: TerritoryType | null) =>
    `groupe-${type ?? ""}-${city}`,
  /** Tous les territoires d'une commune, retenus ou non. */
  city: (city: string) => `commune-${city}`,
  coverage: "couverture",
};

/** Poste dont la liste montre les bâtiments, null pour une liste de territoires. */
export const listedItem = (list: string) =>
  list.startsWith("poste-") ? (list.slice(6) as HousingBalanceItem) : null;

export const binLabel = ({ from, to }: Pick<HistogramBin, "from" | "to">) =>
  to === null ? `${from} logements ou plus` : `${from} à ${to - 1} logements`;

export interface TerritoryListContent {
  title: string;
  help: string;
  items: RankedTerritory[];
}

const smallestFirst = (items: RankedTerritory[]) =>
  items.toSorted((a, b) => countOf(a.territory) - countOf(b.territory));

/** Territoires d'une liste ; null si son nom n'est pas connu (adresse modifiée). */
export function territoryList(
  list: string,
  ranked: RankedTerritory[],
  bins: HistogramBin[],
  /** Sans les filtres de la page : une commune y a tous ses territoires. */
  all: RankedTerritory[] = ranked
): TerritoryListContent | null {
  const included = smallestFirst(ranked.filter((item) => item.included));
  const [kind, ...rest] = list.split("-");
  const name = rest.join("-");
  if (kind === "couverture")
    return {
      title: "Logements à attribuer dans les territoires",
      help: "Territoires avec une résidence à répartir ou un débord à vérifier.",
      items: ranked
        .filter(
          ({ territory: { housing } }) =>
            housing.sharedBuildings + housing.overflowBuildings > 0
        )
        .toSorted(
          (a, b) => missing(b) - missing(a) || order(a).localeCompare(order(b))
        ),
    };
  if (kind === "categorie" && name === "NONE")
    return {
      title: "Territoires non classés",
      help: "Un territoire incomplet n'est jamais jugé trop petit d'office.",
      items: ranked.filter(({ category }) => category === null),
    };
  if (kind === "categorie" && name in BALANCE_CATEGORY) {
    const large = name === "LARGE" || name === "VERY_LARGE";
    const items = included.filter(({ category }) => category === name);
    return {
      title: BALANCE_CATEGORY[name as BalanceCategory].label,
      help:
        name === "TO_CONFIRM"
          ? "Peu de logements connus, mais il en manque peut-être : des bâtiments ont un nombre inconnu."
          : `Territoires de cette catégorie, le plus ${large ? "grand" : "petit"} d'abord.`,
      items: large ? items.toReversed() : items,
    };
  }
  if (kind === "tranche") {
    const bin = bins.find(({ from }) => String(from) === name);
    return (
      (bin && {
        title: binLabel(bin),
        help: "Territoires de cette tranche, le plus petit d'abord.",
        items: included.filter(({ territory }) =>
          bin.territories.includes(territory)
        ),
      }) ??
      null
    );
  }
  if (kind === "groupe") {
    const [type, ...city] = rest;
    const label = TYPE_TRANSLATIONS[type as TerritoryType];
    return {
      title: [city.join("-"), label].filter(Boolean).join(", "),
      help: "Territoires retenus, le plus petit d'abord.",
      items: included.filter(
        ({ territory }) =>
          territory.city === city.join("-") &&
          (!type || territory.type === type)
      ),
    };
  }
  if (kind === "commune")
    return {
      title: `Territoires de ${name}`,
      help: "Tous les types, y compris ceux qui ne sont pas dans les statistiques.",
      items: all
        .filter(({ territory }) => territory.city === name)
        .toSorted((a, b) => order(a).localeCompare(order(b))),
    };
  if (kind === "repere" && included.length > 0)
    return landmarkList(name as Landmark, included);
  return null;
}

const missing = ({ territory: { housing } }: RankedTerritory) =>
  housing.sharedHousing + housing.overflowHousing;
const order = ({ territory }: RankedTerritory) =>
  `${territory.city} ${territory.name}`;

function landmarkList(
  landmark: Landmark,
  included: RankedTerritory[]
): TerritoryListContent | null {
  const counts = included.map(({ territory }) => countOf(territory));
  const keep = (test: (count: number) => boolean) =>
    included.filter(({ territory }) => test(countOf(territory)));
  switch (landmark) {
    case "all":
      return {
        title: "Territoires retenus",
        help: "Du plus petit au plus grand. « ≥ » : le nombre est un minimum.",
        items: included,
      };
    case "min":
      return {
        title: "Nombre le plus bas",
        help: "Territoires au minimum.",
        items: keep((count) => count === counts[0]),
      };
    case "max":
      return {
        title: "Nombre le plus haut",
        help: "Territoires au maximum.",
        items: keep((count) => count === counts[counts.length - 1]),
      };
    case "q1":
      return {
        title: "Premier quart",
        help: "Territoires jusqu'au premier quartile.",
        items: keep((count) => count <= quantile(counts, 0.25)),
      };
    case "q3":
      return {
        title: "Dernier quart",
        help: "Territoires à partir du troisième quartile.",
        items: keep((count) => count >= quantile(counts, 0.75)),
      };
    default:
      return null;
  }
}

/** « 65 » ou « ≥ 65 » quand il manque peut-être des logements. */
export const countText = ({ territory }: RankedTerritory) =>
  territory.housing.housingCount === null
    ? "Inconnu"
    : `${isMinimum(territory) ? "≥ " : ""}${countOf(territory).toLocaleString("fr-FR")}`;

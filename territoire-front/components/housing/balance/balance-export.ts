import { BALANCE_PERIMETER } from "@/components/housing/balance/balance-simulation";
import {
  BALANCE_GAP,
  BalanceState,
  BalanceStats,
  RankedTerritory,
} from "@/lib/housing-balance";
import {
  BALANCE_CATEGORY,
  BALANCE_REFERENCE,
  HousingBalance,
  HousingBalanceExport,
} from "@/models/housing-balance";
import { TYPE_TRANSLATIONS } from "@/models/territory-type";

const round = (value: number) => Math.round(value * 10) / 10;

const CATEGORIES = Object.keys(BALANCE_CATEGORY);
/** Du plus petit au plus grand, puis ceux qui ne sont pas classés, par motif. */
const orderOf = ({ category, gap }: RankedTerritory) =>
  category
    ? CATEGORIES.indexOf(category)
    : CATEGORIES.length + Object.keys(BALANCE_GAP).indexOf(gap!);

/** Le bilan tel qu'il est à l'écran : le classeur ne peut pas donner d'autres catégories. */
export function balanceExport(
  { computedAt, settings }: HousingBalance,
  state: BalanceState,
  target: number | null,
  ranked: RankedTerritory[],
  stats: BalanceStats | null
): HousingBalanceExport {
  const { verySmallPercent, smallPercent, largePercent, veryLargePercent } =
    settings;
  return {
    computedAt,
    commune: state.city,
    target,
    smallPercent,
    largePercent,
    wholeCommune: state.perimeter === "COMMUNE",
    filters: [
      { label: "Commune", value: state.city || "Toutes" },
      {
        label: "Type de territoire",
        value: state.type ? TYPE_TRANSLATIONS[state.type] : "Tous",
      },
      {
        label: "Territoires retenus",
        value:
          state.mode === "STRICT"
            ? "Strict : complets seulement"
            : "Élargi : aussi ceux à qui il ne manque que des nombres inconnus",
      },
      { label: "Comparés à", value: BALANCE_REFERENCE[state.reference] },
      {
        label: "Seuils des catégories",
        value: `${verySmallPercent}, ${smallPercent}, ${largePercent} et ${veryLargePercent} % de la référence`,
      },
      {
        label: "Objectif",
        value: target === null ? "Aucun" : `${target} logements par territoire`,
      },
      {
        label: "Simulation sur",
        value: BALANCE_PERIMETER[state.perimeter],
      },
    ],
    statistics: stats
      ? [
          { label: "Moyenne", value: round(stats.mean) },
          { label: "Médiane", value: round(stats.median) },
          { label: "Minimum", value: stats.min },
          { label: "Maximum", value: stats.max },
          { label: "Premier quartile", value: round(stats.firstQuartile) },
          { label: "Troisième quartile", value: round(stats.thirdQuartile) },
          { label: "Écart type", value: round(stats.deviation) },
          ...(stats.dispersion === null
            ? []
            : [
                {
                  label: "Dispersion (% de la moyenne)",
                  value: round(stats.dispersion),
                },
              ]),
        ]
      : [],
    territories: ranked
      .toSorted((a, b) => orderOf(a) - orderOf(b))
      .map(({ territory, category, gap, included, reference }) => ({
        id: territory.id,
        ranking: category
          ? BALANCE_CATEGORY[category].label
          : `Non classé : ${BALANCE_GAP[gap!].toLowerCase()}`,
        included,
        reference,
      })),
  };
}

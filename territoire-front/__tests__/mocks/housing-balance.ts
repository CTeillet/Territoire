import {
  CommuneBalance,
  HousingBalance,
  HousingBalanceItem,
  HousingTally,
  TerritoryBalance,
} from "@/models/housing-balance";
import { TerritoryHousing } from "@/models/housing";
import { TerritoryType } from "@/models/territory-type";
import { housingOverview, housingSettings, territoryHousing } from "./housing";

const ITEMS: HousingBalanceItem[] = [
  "ASSIGNED",
  "TO_DISTRIBUTE",
  "OVERFLOW",
  "BUSINESS",
  "OUTSIDE",
  "EXCLUDED",
  "ALL",
  "CORRECTED",
  "UNKNOWN",
];

export const communeBalance = (
  name: string,
  items: Partial<Record<HousingBalanceItem, HousingTally>>,
  extra: Partial<CommuneBalance> = {}
): CommuneBalance => ({
  name,
  inseeCode: "91326",
  sourceHousing: items.ALL?.housing ?? 0,
  unknownInside: 0,
  items: Object.fromEntries(
    ITEMS.map((item) => [item, items[item] ?? { buildings: 0, housing: 0 }])
  ) as CommuneBalance["items"],
  ...extra,
});

/** Territoire complet de ce nombre de logements, nommé d'après lui. */
export const territoryBalance = (
  housingCount: number,
  extra: Partial<Omit<TerritoryBalance, "housing">> = {},
  housing: Partial<TerritoryHousing> = {}
): TerritoryBalance => {
  const id = extra.id ?? `t${housingCount}`;
  return {
    id,
    name: `T-${housingCount}`,
    city: "Juvisy",
    type: TerritoryType.HOUSE,
    ...extra,
    housing: territoryHousing({ territoryId: id, housingCount, ...housing }),
  };
};

export const housingBalance = (
  extra: Partial<HousingBalance> = {}
): HousingBalance => ({
  source: housingOverview().source!,
  computedAt: "2026-12-27T11:00:00Z",
  settings: housingSettings(),
  communes: [],
  territories: [],
  ...extra,
});

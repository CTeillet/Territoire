import {
  HousingGroup,
  HousingOverview,
  TerritoryHousing,
} from "@/models/housing";

export const territoryHousing = (
  extra: Partial<TerritoryHousing> = {}
): TerritoryHousing => ({
  territoryId: "t1",
  status: "COMPLETE",
  reliability: "HIGH",
  housingCount: 65,
  sharedBuildings: 0,
  sharedHousing: 0,
  overflowBuildings: 0,
  overflowHousing: 0,
  unknownBuildings: 0,
  unknownToCheck: 0,
  zeroBuildings: 0,
  ...extra,
});

export const housingOverview = (
  territories: TerritoryHousing[] = [territoryHousing()]
): HousingOverview => ({
  enabled: true,
  source: {
    name: "BDNB",
    vintage: "2026-02.b",
    licence: "Licence Ouverte 2.0",
    loadedAt: "2026-12-27T10:00:00Z",
  },
  computedAt: "2026-12-27T11:00:00Z",
  coveragePercent: 95,
  nearbyMeters: 25,
  territories,
});

/** Estimation désactivée, ou sans données chargées. */
export const noHousing = (enabled = true): HousingOverview => ({
  enabled,
  source: null,
  computedAt: null,
  coveragePercent: null,
  nearbyMeters: null,
  territories: [],
});

export const housingGroup = (
  extra: Partial<HousingGroup> = {}
): HousingGroup => ({
  id: "bdnb-bg-1",
  addresses: ["1 Rue Haute"],
  housingCount: 12,
  landRecord: true,
  usage: "Résidentiel collectif",
  fictiveGeometry: false,
  area: 350,
  placement: "SHARED",
  territories: [
    {
      id: "t1",
      name: "R-12",
      city: "Rennes",
      business: false,
      coveragePercent: 60,
      distanceMeters: 0,
    },
  ],
  ...extra,
});

import type { Polygon } from "geojson";
import {
  HousingMapData,
  HousingMapPending,
  HousingMapTerritory,
} from "@/models/housing-map";

const square = (west: number, south: number): Polygon => ({
  type: "Polygon",
  coordinates: [
    [
      [west, south],
      [west + 0.01, south],
      [west + 0.01, south + 0.01],
      [west, south + 0.01],
      [west, south],
    ],
  ],
});

export const mapTerritory = (
  extra: Partial<HousingMapTerritory> = {}
): HousingMapTerritory => ({
  id: "t1",
  name: "R-12",
  city: "Athis-Mons",
  business: false,
  pending: 2,
  label: [2.375, 48.705],
  geometry: square(2.37, 48.7),
  blocks: square(2.37, 48.7),
  ...extra,
});

export const mapPending = (
  extra: Partial<HousingMapPending> = {}
): HousingMapPending => ({
  id: "b1",
  category: "PROPOSAL",
  reliability: "MEDIUM",
  territories: ["t1"],
  bounds: [2.37, 48.7, 2.371, 48.701],
  ...extra,
});

export const mapData = (
  extra: Partial<HousingMapData> = {}
): HousingMapData => ({
  version: "v1",
  minZoom: 14,
  maxZoom: 16,
  counts: { COUNTED: 1200, PROPOSAL: 3 },
  pending: [
    mapPending({ id: "b1" }),
    mapPending({ id: "b2", territories: ["t1", "t2"] }),
    mapPending({ id: "b3", category: "CONTRADICTION", territories: ["t2"] }),
  ],
  territories: [
    mapTerritory(),
    mapTerritory({
      id: "t2",
      name: "Commerces",
      business: true,
      pending: 0,
      geometry: square(2.5, 48.8),
      blocks: square(2.5, 48.8),
      label: [2.505, 48.805],
    }),
  ],
  ...extra,
});

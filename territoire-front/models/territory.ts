import { TerritoryStatus } from "@/models/territory-status";
import { AddressNotToDo } from "@/models/addressNotToDo";
import { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { Assignment } from "@/models/assignment";
import { City } from "@/models/city";
import { TerritoryType } from "@/models/territory-type";
import { TerritoryHousing } from "@/models/housing";

export interface PolygonProperties {
  type: PolygonType | MultiPolygon;
  id?: string | null;
}

export interface Territory {
  id: string;
  name: string;
  status: TerritoryStatus;
  type?: TerritoryType;
  lastModifiedDate: string | null;
  city: City;
  addressesNotToDo: AddressNotToDo[];
  assignments: Assignment[];
  geojson: string;
  note?: string | null;
  /** Carte papier perdue : le territoire est proposé à la réimpression (page « Impression des cartes »). */
  lost?: boolean;
  /** Archivé (date ISO) : hors des listes, des cartes et des statistiques ; son historique reste. */
  archivedAt?: string | null;
  lastVisitedOn: string;
  assignedOn: string;
  waitedFor: string;
  assignedTo: string;
  territoryMapId?: string;
  /** Logements estimés, ajoutés par la page Territoires (cf. lib/housing-api) ; absents de l'API des territoires. */
  housing?: TerritoryHousing;
}

export interface SimplifiedTerritory {
  territoryId: string;
  name: string;
  status: TerritoryStatus;
  type?: TerritoryType;
  cityId: string;
  cityName: string;
  territoryMapId?: string;
}

type PolygonType = "BLOCK" | "CONCAVE_HULL";

export type TerritoryFeature = Feature<Polygon, Territory>;

export type TerritoryCollection = FeatureCollection<Polygon, Territory>;

/** Carte de couverture d'une période (GET /api/territoires/statistiques/carte-couverture). */
export interface TerritoryCoverageProperties {
  id: string;
  name: string;
  city: string;
  type: TerritoryType;
  parcouru: boolean;
}

export type TerritoryCoverageMap = FeatureCollection<
  MultiPolygon | null,
  TerritoryCoverageProperties
>;

import {
  HousingControl,
  HousingFarPage,
  HousingGroup,
  HousingOverview,
  HousingSettings,
} from "@/models/housing";
import { apiRequest } from "@/utils/api-request";

/** Estimation du nombre de logements (cf. HousingController). */

const API_URL = "/api/logements";
const SETTINGS_URL = "/api/settings/logements";

export const fetchHousingOverview = () =>
  apiRequest<HousingOverview>(
    `${API_URL}/territoires`,
    {},
    "Impossible de charger les logements des territoires"
  );

export const fetchTerritoryHousing = (territoryId: string) =>
  apiRequest<HousingOverview>(
    `${API_URL}/territoires/${territoryId}`,
    {},
    "Impossible de charger les logements du territoire"
  );

export const fetchHousingBuildings = (territoryId: string) =>
  apiRequest<HousingGroup[]>(
    `${API_URL}/territoires/${territoryId}/batiments`,
    {},
    "Impossible de charger les bâtiments du territoire"
  );

export const fetchHousingControl = () =>
  apiRequest<HousingControl>(
    `${API_URL}/controle`,
    {},
    "Impossible de charger les bâtiments à contrôler"
  );

export const fetchFarHousing = (search: string, page: number) =>
  apiRequest<HousingFarPage>(
    `${API_URL}/controle/eloignes?${new URLSearchParams({ recherche: search, page: String(page) })}`,
    {},
    "Impossible de charger les bâtiments éloignés"
  );

export const fetchHousingSettings = () =>
  apiRequest<HousingSettings>(
    SETTINGS_URL,
    {},
    "Impossible de charger les réglages des logements"
  );

export const saveHousingSettings = (settings: HousingSettings) =>
  apiRequest<HousingSettings>(
    SETTINGS_URL,
    { method: "PUT", body: JSON.stringify(settings) },
    "Impossible d'enregistrer les réglages des logements"
  );

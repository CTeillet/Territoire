import {
  HousingControl,
  HousingCorrectionRequest,
  HousingFarPage,
  HousingGroup,
  HousingGroupDetail,
  HousingOverview,
  HousingPreview,
  HousingSettings,
  HousingSourceStatus,
} from "@/models/housing";
import {
  HousingBalance,
  HousingBalanceExport,
  HousingBalanceItem,
} from "@/models/housing-balance";
import { apiErrorMessage } from "@/utils/api-error";
import { HousingMapData, HousingMapPlace } from "@/models/housing-map";
import { apiRequest } from "@/utils/api-request";
import { authFetch } from "@/utils/auth-fetch";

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

/**
 * Effet d'un pâté sur les logements, sans rien enregistrer ; null si l'estimation est désactivée ou sans données.
 * `body` : HousingPreviewRequest en JSON.
 */
export async function fetchHousingPreview(
  territoryId: string,
  body: string,
  signal: AbortSignal
): Promise<HousingPreview | null> {
  const response = await authFetch(
    `${API_URL}/territoires/${territoryId}/apercu`,
    { method: "POST", body, signal }
  );
  if (!response.ok) {
    throw new Error(
      await apiErrorMessage(response, "Impossible d'estimer les logements")
    );
  }
  return response.status === 204 ? null : response.json();
}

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

export const fetchHousingBalance = () =>
  apiRequest<HousingBalance>(
    `${API_URL}/bilan`,
    {},
    "Impossible de charger le bilan des logements"
  );

/** Bâtiments derrière un chiffre du bilan ; `commune` vide pour toutes. */
export const fetchBalanceBuildings = (
  item: HousingBalanceItem,
  commune: string,
  search: string,
  page: number
) =>
  apiRequest<HousingFarPage>(
    `${API_URL}/bilan/batiments?${new URLSearchParams({ poste: item, commune, recherche: search, page: String(page) })}`,
    {},
    "Impossible de charger les bâtiments"
  );

/** Classeur Excel du bilan affiché. */
export async function exportHousingBalance(request: HousingBalanceExport) {
  const response = await authFetch(`${API_URL}/bilan/export`, {
    method: "POST",
    body: JSON.stringify(request),
  });
  if (!response.ok) {
    throw new Error(
      await apiErrorMessage(response, "Impossible d'exporter le bilan")
    );
  }
  return response.blob();
}

const groupUrl = (groupId: string) =>
  `${API_URL}/batiments/${encodeURIComponent(groupId)}`;

export const fetchHousingGroup = (groupId: string) =>
  apiRequest<HousingGroupDetail>(
    groupUrl(groupId),
    {},
    "Impossible de charger le bâtiment"
  );

export const saveHousingCorrection = (
  groupId: string,
  request: HousingCorrectionRequest
) =>
  apiRequest<HousingGroupDetail>(
    `${groupUrl(groupId)}/correction`,
    { method: "PUT", body: JSON.stringify(request) },
    "Impossible d'enregistrer la correction"
  );

export async function withdrawHousingCorrection(correctionId: string) {
  const response = await authFetch(`${API_URL}/corrections/${correctionId}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(
      await apiErrorMessage(response, "Impossible de retirer la correction")
    );
  }
}

/** Reprend, sur un bâtiment actuel, la correction d'un bâtiment disparu de la source. */
export const moveHousingCorrection = (correctionId: string, groupId: string) =>
  apiRequest<HousingGroupDetail>(
    `${API_URL}/corrections/${correctionId}/rattachement`,
    { method: "POST", body: JSON.stringify({ groupId }) },
    "Impossible de rattacher la correction"
  );

/** Carte des bâtiments : version, contours et nombre de bâtiments par état. */
export const fetchHousingMap = () =>
  apiRequest<HousingMapData>(
    `${API_URL}/carte`,
    {},
    "Impossible de charger la carte des bâtiments"
  );

/** État et emprise d'un bâtiment. */
export const fetchHousingMapPlace = (groupId: string) =>
  apiRequest<HousingMapPlace>(
    `${API_URL}/carte/batiments/${encodeURIComponent(groupId)}`,
    {},
    "Impossible de situer le bâtiment"
  );

/** Adresses de bâtiments contenant ce texte, vingt au plus. */
export const searchHousingMap = (text: string) =>
  apiRequest<HousingMapPlace[]>(
    `${API_URL}/carte/recherche?texte=${encodeURIComponent(text)}`,
    {},
    "La recherche d'adresse a échoué"
  );

/** Les quatre sources de données, chargées ou non. */
export const fetchHousingSources = () =>
  apiRequest<HousingSourceStatus[]>(
    `${API_URL}/sources`,
    {},
    "Impossible de charger l'état des sources de logements"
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

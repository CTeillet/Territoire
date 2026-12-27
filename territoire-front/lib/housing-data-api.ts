import {
  HousingCommune,
  HousingData,
  HousingImportReview,
  HousingUpload,
  HousingVersion,
} from "@/models/housing-data";
import { HousingSourceCode } from "@/models/housing";
import { apiErrorMessage } from "@/utils/api-error";
import { apiRequest } from "@/utils/api-request";
import { authFetch } from "@/utils/auth-fetch";

/** Import des données de logements, réservé aux administrateurs (cf. HousingDataController). */

const API_URL = "/api/logements/donnees";

export const fetchHousingData = () =>
  apiRequest<HousingData>(
    API_URL,
    {},
    "Impossible de charger les données des logements"
  );

export const createHousingUpload = (source: HousingSourceCode, file: File) =>
  apiRequest<HousingUpload>(
    `${API_URL}/envois`,
    {
      method: "POST",
      body: JSON.stringify({
        source,
        fileName: file.name,
        fileSize: file.size,
      }),
    },
    "Impossible de commencer l'envoi"
  );

/** TMS télécharge la source lui-même, puis la charge. */
export const downloadHousingSource = (source: HousingSourceCode) =>
  apiRequest<HousingUpload>(
    `${API_URL}/telechargements/${source}`,
    { method: "POST" },
    "Impossible de commencer le téléchargement"
  );

export const fetchHousingVersions = () =>
  apiRequest<HousingVersion[]>(
    `${API_URL}/nouveautes`,
    {},
    "Impossible de chercher les nouvelles versions"
  );

export const fetchHousingUpload = (id: string) =>
  apiRequest<HousingUpload>(
    `${API_URL}/envois/${id}`,
    {},
    "Impossible de suivre l'envoi"
  );

/** Réponse brute : l'envoi en morceaux réagit au code (cf. lib/housing-upload.ts). */
export const putHousingChunk = (
  id: string,
  position: number,
  chunk: Blob,
  signal: AbortSignal
) =>
  authFetch(`${API_URL}/envois/${id}/contenu?position=${position}`, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: chunk,
    signal,
  });

export const fetchUploadCommunes = (id: string) =>
  apiRequest<HousingCommune[]>(
    `${API_URL}/envois/${id}/communes`,
    {},
    "Impossible de lire les communes du fichier"
  );

export const loadHousingUpload = (
  id: string,
  vintage: string,
  communes: string[]
) =>
  apiRequest<HousingUpload>(
    `${API_URL}/envois/${id}/chargement`,
    { method: "POST", body: JSON.stringify({ vintage, communes }) },
    "Impossible de lancer le chargement"
  );

export async function cancelHousingUpload(id: string) {
  const response = await authFetch(`${API_URL}/envois/${id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(
      await apiErrorMessage(response, "Impossible d'abandonner l'envoi")
    );
  }
}

export const fetchImportReview = (importId: string) =>
  apiRequest<HousingImportReview>(
    `${API_URL}/imports/${importId}`,
    {},
    "Impossible de lire cet import"
  );

export const activateHousingImport = (importId: string) =>
  apiRequest<HousingData>(
    `${API_URL}/imports/${importId}/activation`,
    { method: "POST" },
    "Impossible d'activer ces données"
  );

export const rollbackHousingData = () =>
  apiRequest<HousingData>(
    `${API_URL}/retour`,
    { method: "POST" },
    "Impossible de revenir à la version précédente"
  );

export const purgeHousingData = () =>
  apiRequest<HousingData>(
    `${API_URL}/nettoyage`,
    { method: "POST" },
    "Impossible de supprimer les anciens imports"
  );

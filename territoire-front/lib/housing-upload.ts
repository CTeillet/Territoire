import { HousingUpload } from "@/models/housing-data";
import { fetchHousingUpload, putHousingChunk } from "@/lib/housing-data-api";
import { apiErrorMessage } from "@/utils/api-error";

/** Envoi d'un gros fichier en morceaux, qui survit aux coupures et à la limite de taille du serveur web. */

export const MAX_CHUNK = 5 * 1024 * 1024;
/** Sous la limite par défaut de nginx (1 Mo). */
export const MIN_CHUNK = 512 * 1024;
/** Attente avant chaque nouvel essai, en ms. */
const RETRY_DELAYS = [1000, 3000, 8000, 15000];

export const isAbort = (error: unknown) =>
  error instanceof DOMException && error.name === "AbortError";

const pause = (delay: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new DOMException("Envoi mis en pause", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, delay);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });

/**
 * Envoie la suite du fichier, à partir de ce que le serveur a déjà. Un morceau trop gros est coupé en deux ; une panne
 * est retentée. Lève l'erreur du serveur si le fichier est refusé, une AbortError si `signal` met l'envoi en pause.
 */
export async function sendFile(
  upload: HousingUpload,
  file: Blob,
  signal: AbortSignal,
  onProgress: (upload: HousingUpload) => void
): Promise<HousingUpload> {
  let current = upload;
  let size = MAX_CHUNK;
  let failures = 0;
  while (current.received < file.size) {
    signal.throwIfAborted();
    const start = current.received;
    let response: Response | null = null;
    try {
      response = await putHousingChunk(
        current.id,
        start,
        file.slice(start, start + size),
        signal
      );
    } catch (error) {
      if (signal.aborted || isAbort(error)) throw error;
    }
    if (response?.ok) {
      current = await response.json();
      failures = 0;
      onProgress(current);
      continue;
    }
    const tooBig = response?.status === 413;
    if (tooBig && size > MIN_CHUNK) {
      size = Math.max(MIN_CHUNK, size / 2);
      continue;
    }
    if (response && response.status < 500) {
      throw new Error(
        tooBig
          ? "Le serveur web refuse même les petits morceaux : sa limite d'envoi est à relever"
          : await apiErrorMessage(response, "Le serveur a refusé le fichier")
      );
    }
    if (failures === RETRY_DELAYS.length) {
      throw new Error(
        "La connexion au serveur est perdue. Ce qui est déjà envoyé est gardé : reprenez plus tard."
      );
    }
    // Un serveur web peut couper la connexion au lieu de répondre « trop gros »
    size = Math.max(MIN_CHUNK, size / 2);
    await pause(RETRY_DELAYS[failures++], signal);
    try {
      current = await fetchHousingUpload(current.id);
    } catch {
      // Toujours coupé : l'essai suivant le dira
    }
  }
  return current;
}

/** Millésime lu dans le nom du fichier de la BDNB : « open_data_millesime_2026-02-b_dep91_csv.zip » donne « 2026-02.b ». */
export function vintageOf(fileName: string): string {
  const match = /millesime_(\d{4}-\d{2})-([a-z])(?=[_.])/i.exec(fileName);
  return match ? `${match[1]}.${match[2].toLowerCase()}` : "";
}

/** « 347 Mo » ; en méga-octets, comme les navigateurs. */
export const formatSize = (bytes: number) =>
  bytes < 1e6
    ? `${Math.max(1, Math.round(bytes / 1e3)).toLocaleString("fr-FR")} ko`
    : `${Math.round(bytes / 1e6).toLocaleString("fr-FR")} Mo`;

/** « environ 4 min » ; `null` tant que le débit n'est pas connu. */
export function remainingTime(
  sent: number,
  elapsed: number,
  left: number
): string | null {
  if (sent <= 0 || elapsed < 2000) return null;
  const seconds = (left * elapsed) / sent / 1000;
  return seconds < 60
    ? "moins d'une minute"
    : `environ ${Math.ceil(seconds / 60).toLocaleString("fr-FR")} min`;
}

import { useEffect, useState } from "react";
import { fetchHousingPreview } from "@/lib/housing-api";
import { HousingPreview, HousingPreviewRequest } from "@/models/housing";

/** Attente après la dernière modification du tracé : un calcul par pause, pas un par point. */
export const PREVIEW_DELAY_MS = 350;

interface Result {
  key: string;
  preview: HousingPreview | null;
  error: string | null;
}

/**
 * Effet d'un pâté dessiné ou retiré sur les logements du territoire. Un changement annule la demande en cours ; en
 * attendant la suivante, le dernier aperçu reste donné avec `loading`.
 */
export function useHousingPreview(
  territoryId: string,
  request: HousingPreviewRequest | null
) {
  const key = request && JSON.stringify(request);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!key) {
      // Tracé terminé ou abandonné : son aperçu ne doit pas servir au suivant
      const timer = setTimeout(() => setResult(null));
      return () => clearTimeout(timer);
    }
    const controller = new AbortController();
    const settle = (
      preview: HousingPreview | null,
      error: string | null = null
    ) => {
      if (!controller.signal.aborted) setResult({ key, preview, error });
    };
    const timer = setTimeout(
      () =>
        fetchHousingPreview(territoryId, key, controller.signal).then(
          (preview) => settle(preview),
          (e: Error) => settle(null, e.message)
        ),
      PREVIEW_DELAY_MS
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [territoryId, key]);

  return {
    preview: key ? (result?.preview ?? null) : null,
    error: result?.key === key ? (result?.error ?? null) : null,
    loading: key !== null && result?.key !== key,
  };
}

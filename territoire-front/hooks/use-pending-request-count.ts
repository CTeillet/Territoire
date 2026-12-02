"use client";

import { useEffect, useState } from "react";
import {
  fetchPendingTerritoryRequestCount,
  TERRITORY_REQUESTS_CHANGED,
} from "@/lib/territory-request-api";

/**
 * Nombre de demandes de territoire en attente (pastille de la rubrique Demandes), rafraîchi à chaque navigation et
 * après chaque action sur une demande. 0 tant que `enabled` est faux.
 */
export function usePendingRequestCount(enabled: boolean, pathname: string) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const refresh = () =>
      fetchPendingTerritoryRequestCount()
        .then((value) => !cancelled && setCount(value))
        .catch(() => {
          // Compteur indicatif : une erreur ne doit pas gêner la navigation
        });
    refresh();
    window.addEventListener(TERRITORY_REQUESTS_CHANGED, refresh);
    return () => {
      cancelled = true;
      window.removeEventListener(TERRITORY_REQUESTS_CHANGED, refresh);
    };
  }, [enabled, pathname]);

  return enabled ? count : 0;
}

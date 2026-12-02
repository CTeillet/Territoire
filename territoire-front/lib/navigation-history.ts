import { isOutsideApp } from "@/lib/app-routes";

/**
 * Historique de navigation lu par l'API Navigation (Safari et l'app iOS depuis iOS 26.2, Chrome, Edge, Firefox) :
 * elle seule dit quelle page précède la page affichée, y compris après un retour par geste ou un rechargement.
 * Sans elle, le bouton retour mène à la page parente, comme avant. À appeler dans le navigateur seulement.
 */

interface HistoryEntry {
  readonly url: string | null;
  readonly index: number;
}

/** Partie de l'API Navigation utilisée ici (absente des anciens navigateurs). */
interface NavigationHistory extends EventTarget {
  readonly currentEntry: HistoryEntry | null;
  entries(): HistoryEntry[];
}

function navigationHistory(): NavigationHistory | null {
  if (typeof window === "undefined") return null;
  const navigation = (window as unknown as { navigation?: NavigationHistory })
    .navigation;
  return typeof navigation?.entries === "function" ? navigation : null;
}

/**
 * Chemin (avec ses paramètres) de la page précédente dans l'historique, si c'est une page de l'application de
 * gestion ; null sinon (première page ouverte, autre site, page de connexion, API Navigation absente).
 */
export function previousAppPath(): string | null {
  const navigation = navigationHistory();
  const current = navigation?.currentEntry;
  if (!navigation || !current || current.index < 1) return null;
  const previous = navigation.entries()[current.index - 1];
  if (!previous?.url) return null;
  const url = new URL(previous.url);
  if (url.origin !== window.location.origin || isOutsideApp(url.pathname))
    return null;
  return url.pathname + url.search;
}

/**
 * Prévient à chaque changement de page, retours par geste compris. Next.js écrit l'historique pendant un
 * useInsertionEffect, où React interdit toute mise à jour : la notification attend la fin du rendu en cours.
 */
export function subscribeToHistory(onChange: () => void): () => void {
  let active = true;
  const notify = () =>
    queueMicrotask(() => {
      if (active) onChange();
    });
  const navigation = navigationHistory();
  const target: EventTarget = navigation ?? window;
  const type = navigation ? "currententrychange" : "popstate";
  target.addEventListener(type, notify);
  return () => {
    active = false;
    target.removeEventListener(type, notify);
  };
}

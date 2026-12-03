import { useSyncExternalStore } from "react";

/**
 * Titre de chaque page visitée (nom d'une personne, d'un territoire...), pour le libellé du bouton retour et le
 * titre de la barre du haut sur téléphone. Gardé le temps de la session de l'onglet (ou de l'app), comme
 * l'historique : un rechargement ne fait pas perdre les libellés.
 */

const STORAGE_KEY = "tms:titres-des-pages";
/** Assez pour tout l'historique d'une session ; les plus anciens titres sont oubliés au-delà. */
const MAX_TITLES = 100;

let titles: Record<string, string> | null = null;
const listeners = new Set<() => void>();

function read(): Record<string, string> {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "{}");
    return stored && typeof stored === "object" && !Array.isArray(stored)
      ? stored
      : {};
  } catch {
    // Stockage indisponible ou illisible : les titres par défaut des rubriques suffisent
    return {};
  }
}

function load(): Record<string, string> {
  if (!titles) titles = read();
  return titles;
}

/** Retient le titre de la page `pathname` (sans paramètres d'URL). */
export function setPageTitle(pathname: string, title: string) {
  const current = load();
  if (current[pathname] === title) return;
  const entries = Object.entries(current).filter(([path]) => path !== pathname);
  titles = Object.fromEntries([
    ...entries.slice(-(MAX_TITLES - 1)),
    [pathname, title],
  ]);
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(titles));
  } catch {
    // Quota ou navigation privée : le titre reste connu jusqu'au prochain rechargement
  }
  listeners.forEach((listener) => listener());
}

export function getPageTitle(pathname: string): string | undefined {
  return load()[pathname];
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Titre retenu pour une page, mis à jour dès qu'elle le donne ; undefined au rendu serveur. */
export function usePageTitle(pathname: string | null): string | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (pathname ? getPageTitle(pathname) : undefined),
    () => undefined
  );
}

/** Oublie tous les titres (tests). */
export function resetPageTitles() {
  titles = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Rien à oublier
  }
}

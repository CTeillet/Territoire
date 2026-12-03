"use client";

import { type MouseEvent, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { defaultTitleOf } from "@/lib/app-routes";
import { previousAppPath, subscribeToHistory } from "@/lib/navigation-history";
import { usePageTitle } from "@/lib/page-titles";

export interface BackTarget {
  /** Page où mène le bouton, avec ses paramètres d'URL. */
  href: string;
  /** Titre de cette page (nom de la personne, du territoire, ou de la rubrique). */
  title: string;
  /** Vrai : retour à la page précédente de l'historique (comme le geste de retour), et non ouverture d'une page. */
  inHistory: boolean;
}

/** Page précédente de l'historique si c'est une page de l'application ; null au rendu serveur. */
export function usePreviousAppPath(): string | null {
  return useSyncExternalStore(subscribeToHistory, previousAppPath, () => null);
}

/**
 * Bouton retour qui suit l'historique : il ramène à la page d'où l'on vient (une personne, les territoires en
 * retard...). Sans page précédente dans l'application (lien ouvert directement), il ouvre la page parente
 * `fallback` à la place de la page affichée. Null si `fallback` l'est (onglet, sans retour).
 */
export function useBackNavigation(
  fallback: { href: string; title?: string } | null
): {
  target: BackTarget | null;
  onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
} {
  const router = useRouter();
  const previous = usePreviousAppPath();
  const href = previous ?? fallback?.href ?? null;
  const pathname = href?.split("?")[0] ?? null;
  const storedTitle = usePageTitle(pathname);

  const target: BackTarget | null =
    fallback && href && pathname
      ? {
          href,
          inHistory: previous !== null,
          title:
            (previous ? storedTitle : fallback.title) ??
            storedTitle ??
            defaultTitleOf(pathname),
        }
      : null;

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!target?.inHistory) return;
    // Ctrl/⌘-clic ou clic du milieu : la page précédente s'ouvre dans un nouvel onglet, comme un lien
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    router.back();
  };

  return { target, onClick };
}

/**
 * Quitte la page affichée, par exemple après sa suppression : retour à la page précédente de l'application, sinon
 * ouverture de `fallbackHref` à sa place. Un retour (par geste ou bouton) ne ramène donc jamais à la page supprimée.
 */
export function useLeavePage(): (fallbackHref: string) => void {
  const router = useRouter();
  return (fallbackHref) => {
    if (previousAppPath()) router.back();
    else router.replace(fallbackHref);
  };
}

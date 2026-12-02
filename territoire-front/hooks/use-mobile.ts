import * as React from "react";

const MOBILE_BREAKPOINT = 768;
const MOBILE_QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`;

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(MOBILE_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/** Largeur de téléphone au moment de l'appel, hors rendu (gestes, clavier). */
export function isMobileViewport() {
  return window.matchMedia(MOBILE_QUERY).matches;
}

/** Largeur de téléphone ; faux pendant le rendu serveur et l'hydratation. */
export function useIsMobile() {
  return React.useSyncExternalStore(
    subscribe,
    () => window.innerWidth < MOBILE_BREAKPOINT,
    () => false
  );
}

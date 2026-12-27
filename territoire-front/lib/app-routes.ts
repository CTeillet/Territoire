/**
 * Organisation des pages de l'application de gestion sur téléphone, comme une app iPhone : une barre d'onglets en
 * bas, des pages « racines » (une par onglet) et des pages ouvertes depuis elles, avec un bouton retour.
 */

/** Pages des onglets : ni bouton retour, ni page parente. */
export const TAB_ROOTS = [
  "/",
  "/territoires",
  "/personnes",
  "/demandes",
  "/plus",
] as const;

/** Listes particulières de territoires, rangées sous « Plus » et non sous l'onglet Territoires. */
const TERRITORY_LISTS =
  /^\/territoires\/(retards|non-parcourus|impression|logements)$/;

/** Fiche d'un bâtiment, ouverte depuis le contrôle des logements. */
const HOUSING_BUILDING = /^\/territoires\/logements\/[^/]+$/;

/** Rubriques rangées sous l'onglet « Plus », avec leurs fiches (une campagne, par exemple). */
const MORE_SECTIONS = /^\/(campagnes|statistiques|parametres)(\/|$)/;

/** Pages hors de l'application de gestion : le bouton retour n'y ramène jamais. */
export function isOutsideApp(pathname: string): boolean {
  return pathname === "/login" || pathname.startsWith("/m/");
}

export function isTabRoot(pathname: string): boolean {
  return (TAB_ROOTS as readonly string[]).includes(pathname);
}

/** Onglet mis en avant pour une page, ou null pour une page hors des onglets. */
export function tabOf(pathname: string): string | null {
  if (pathname === "/") return "/";
  if (
    pathname === "/plus" ||
    TERRITORY_LISTS.test(pathname) ||
    HOUSING_BUILDING.test(pathname) ||
    MORE_SECTIONS.test(pathname)
  )
    return "/plus";
  const section = TAB_ROOTS.find(
    (root) =>
      root !== "/" && (pathname === root || pathname.startsWith(`${root}/`))
  );
  return section ?? null;
}

/**
 * Page où mène le bouton retour quand l'historique ne permet pas d'y revenir (lien ouvert directement, par
 * exemple) : la liste d'une fiche, « Plus » pour les rubriques qui y sont rangées. Null pour un onglet.
 */
export function parentOf(pathname: string): string | null {
  if (isTabRoot(pathname) || isOutsideApp(pathname)) return null;
  // Rubrique de premier niveau hors onglets (campagnes, statistiques...) ou liste particulière de territoires
  if (/^\/[^/]+$/.test(pathname) || TERRITORY_LISTS.test(pathname))
    return "/plus";
  const parent = pathname.slice(0, pathname.lastIndexOf("/"));
  return parent === "" ? "/" : parent;
}

/** Titres des rubriques, et des fiches tant que la page n'a pas donné le sien (cf. lib/page-titles). */
const TITLES: Record<string, string> = {
  "/": "Tableau de bord",
  "/territoires": "Territoires",
  "/territoires/retards": "Territoires en retard",
  "/territoires/non-parcourus": "Territoires non parcourus",
  "/territoires/impression": "Impression des cartes",
  "/territoires/logements": "Contrôle des logements",
  "/personnes": "Personnes",
  "/demandes": "Demandes",
  "/campagnes": "Campagnes",
  "/statistiques": "Statistiques",
  "/parametres": "Paramètres",
  "/plus": "Plus",
};

const DETAIL_TITLES: Record<string, string> = {
  "/territoires": "Territoire",
  "/territoires/logements": "Bâtiment",
  "/personnes": "Personne",
  "/campagnes": "Campagne",
};

export function defaultTitleOf(pathname: string): string {
  if (TITLES[pathname]) return TITLES[pathname];
  const list = pathname.slice(0, pathname.lastIndexOf("/"));
  return DETAIL_TITLES[list] ?? "TMS";
}

/**
 * Où en est l'utilisateur dans « Contrôle des logements » : garde l'onglet, le filtre et la recherche au retour d'une
 * fiche, et permet de passer d'un bâtiment au suivant. La liste est figée au départ : un bâtiment traité peut en sortir
 * sans décaler les autres.
 */
const STORAGE_KEY = "housing-review";

export interface HousingReviewState {
  /** Liste ou carte. */
  view?: string;
  category: string;
  filter: string;
  search: string;
  /** Bâtiments affichés, dans l'ordre. */
  ids: string[];
  /** Dernier bâtiment ouvert. */
  last: string | null;
}

export function readHousingReview(): HousingReviewState | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null");
    return Array.isArray(stored?.ids) ? stored : null;
  } catch {
    return null;
  }
}

export function saveHousingReview(state: HousingReviewState) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Stockage plein ou refusé : la liste repart du début
  }
}

/** Place d'un bâtiment dans la liste d'où il vient, null s'il n'en vient pas. */
export function housingReviewPosition(groupId: string) {
  const ids = readHousingReview()?.ids ?? [];
  const index = ids.indexOf(groupId);
  if (index < 0) return null;
  return {
    index,
    count: ids.length,
    previous: ids[index - 1] ?? null,
    next: ids[index + 1] ?? null,
  };
}

/**
 * Bâtiments avant et après celui-ci. S'il vient de sortir de la liste (traité), ce sont ceux qui l'entouraient dans la
 * liste d'où il vient ; s'il n'y a jamais été, la liste commence au premier.
 */
export function reviewNeighbours(
  ids: string[],
  current: string | null,
  trail: string[]
) {
  const index = current ? ids.indexOf(current) : -1;
  if (index >= 0)
    return {
      index,
      previous: ids[index - 1] ?? null,
      next: ids[index + 1] ?? null,
    };
  const left = current ? trail.indexOf(current) : -1;
  if (left < 0) return { index, previous: null, next: ids[0] ?? null };
  const kept = (id: string) => ids.includes(id);
  return {
    index,
    previous: trail.slice(0, left).findLast(kept) ?? null,
    next: trail.slice(left).find(kept) ?? null,
  };
}

/** Où reprendre dans la liste actuelle : le dernier bâtiment ouvert, ou s'il n'y est plus le premier qui le suivait. */
export function resumeHousingReview(
  state: HousingReviewState | null,
  ids: string[]
): string | null {
  if (!state?.last) return null;
  const after = state.ids.slice(Math.max(0, state.ids.indexOf(state.last)));
  return after.find((id) => ids.includes(id)) ?? null;
}

export const housingBuildingUrl = (groupId: string) =>
  `/territoires/logements/${encodeURIComponent(groupId)}`;

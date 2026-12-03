/**
 * Volet du téléphone (fenêtres Dialog, cf. components/ui/dialog.tsx et hooks/use-bottom-sheet.ts) : quand un
 * glissement vers le bas le ferme, et quelle hauteur le clavier cache en bas de l'écran.
 */

/** Part de la hauteur du volet au-delà de laquelle le lâcher le ferme. */
export const SHEET_DISMISS_RATIO = 0.25;
/** Vitesse (px/ms) d'un coup de doigt vers le bas qui ferme le volet même s'il n'a pas assez descendu. */
export const SHEET_DISMISS_VELOCITY = 0.4;
/** Distance minimale d'un coup de doigt rapide : un simple toucher de la poignée ne ferme rien. */
const MIN_FLICK_DISTANCE = 10;
/** En dessous, un écart entre la page et la zone visible n'est pas le clavier (barre d'outils de Safari…). */
const MIN_KEYBOARD_HEIGHT = 80;

/** Le volet, lâché après avoir descendu de `distance` px à `velocity` px/ms, doit-il se fermer ? */
export function shouldDismissSheet({
  distance,
  height,
  velocity,
}: {
  distance: number;
  height: number;
  velocity: number;
}): boolean {
  if (distance <= 0) return false;
  return (
    distance >= height * SHEET_DISMISS_RATIO ||
    (velocity >= SHEET_DISMISS_VELOCITY && distance >= MIN_FLICK_DISTANCE)
  );
}

/**
 * Hauteur (px) cachée par le clavier en bas de la page. iOS ne raccourcit pas la page quand le clavier s'ouvre :
 * seule la zone visible (visualViewport) rétrécit, et un élément fixé en bas de la page passe sous le clavier.
 * 0 sans clavier, et pendant un zoom (la zone visible rétrécit alors aussi).
 */
export function keyboardInset(
  viewport: Pick<VisualViewport, "height" | "offsetTop" | "scale">,
  pageHeight: number
): number {
  if (viewport.scale > 1.01) return 0;
  const hidden = Math.round(pageHeight - viewport.height - viewport.offsetTop);
  return hidden >= MIN_KEYBOARD_HEIGHT ? hidden : 0;
}

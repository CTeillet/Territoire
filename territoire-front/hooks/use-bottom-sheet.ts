"use client";

import * as React from "react";
import { isMobileViewport } from "@/hooks/use-mobile";
import { keyboardInset, shouldDismissSheet } from "@/lib/bottom-sheet";

/** Où le doigt peut saisir le volet : sa poignée et l'en-tête de la fenêtre. */
const DRAG_ZONE = '[data-slot="dialog-handle"], [data-slot="dialog-header"]';
/** Un appui sur un contrôle de l'en-tête reste un appui, pas le début d'un glissement. */
const INTERACTIVE =
  'a[href], button, input, select, textarea, label, [role="button"], [contenteditable="true"]';
/** Courbe des volets d'iOS : départ vif, arrivée douce. */
const SHEET_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
/** Un doigt resté immobile avant d'être levé n'a plus d'élan. */
const VELOCITY_TIMEOUT_MS = 100;
/** Marge laissée entre le champ actif et le bord du volet quand le clavier s'ouvre. */
const FIELD_MARGIN = 16;

type Drag = {
  pointerId: number;
  startY: number;
  lastY: number;
  lastTime: number;
  velocity: number;
};

/** Ramène dans le volet le champ en cours de saisie, s'il est passé sous le bord. */
function revealFocusedField(sheet: HTMLElement) {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !sheet.contains(field)) return;
  const box = sheet.getBoundingClientRect();
  const rect = field.getBoundingClientRect();
  if (rect.bottom > box.bottom - FIELD_MARGIN) {
    sheet.scrollTop += rect.bottom - box.bottom + FIELD_MARGIN;
  } else if (rect.top < box.top + FIELD_MARGIN) {
    sheet.scrollTop -= box.top + FIELD_MARGIN - rect.top;
  }
}

/**
 * Pose le volet sur le clavier : --keyboard-inset le remonte, --visible-height borne sa hauteur à la zone visible,
 * data-keyboard retire la marge du trait d'accueil (caché par le clavier).
 */
function followKeyboard(sheet: HTMLElement, viewport: VisualViewport) {
  const inset = isMobileViewport()
    ? keyboardInset(viewport, window.innerHeight)
    : 0;
  if (inset === 0) {
    if (!("keyboard" in sheet.dataset)) return;
    delete sheet.dataset.keyboard;
    sheet.style.removeProperty("--keyboard-inset");
    sheet.style.removeProperty("--visible-height");
    return;
  }
  sheet.dataset.keyboard = "";
  sheet.style.setProperty("--keyboard-inset", `${inset}px`);
  sheet.style.setProperty("--visible-height", `${viewport.height}px`);
  revealFocusedField(sheet);
}

/**
 * Comportement de volet d'une fenêtre sur téléphone, comme sur iPhone :
 * - la saisir par sa poignée ou son en-tête et la glisser vers le bas la ferme, si `requestClose` l'accepte
 *   (sinon, modifications non enregistrées par exemple, elle remonte) ; le contenu, lui, défile normalement ;
 * - quand le clavier s'ouvre, elle se pose dessus et garde le champ actif visible.
 * Sur ordinateur, les gestes sont ignorés et la fenêtre ne bouge pas.
 */
export function useBottomSheet(requestClose: () => boolean) {
  const sheetRef = React.useRef<HTMLDivElement | null>(null);
  const overlayRef = React.useRef<HTMLDivElement | null>(null);
  const drag = React.useRef<Drag | null>(null);

  // Attaché à la fenêtre ouverte : suit le clavier tant qu'elle est affichée
  const attachSheet = React.useCallback((node: HTMLDivElement | null) => {
    sheetRef.current = node;
    const viewport = window.visualViewport;
    if (!node || !viewport) return;
    const update = () => followKeyboard(node, viewport);
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      sheetRef.current = null;
    };
  }, []);

  /** Descend le volet de `offset` px sous le doigt, ou le ramène (0) en douceur ; le fond s'éclaircit à mesure. */
  const moveSheet = (offset: number, animate: boolean) => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.style.transition = animate ? `transform 0.3s ${SHEET_EASE}` : "none";
    sheet.style.transform = offset > 0 ? `translateY(${offset}px)` : "";
    const overlay = overlayRef.current;
    if (!overlay) return;
    overlay.style.transition = animate ? `opacity 0.3s ${SHEET_EASE}` : "none";
    overlay.style.opacity =
      offset > 0
        ? String(Math.max(0, 1 - offset / (sheet.offsetHeight || 1)))
        : "";
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !isMobileViewport()) return;
    const target = event.target as Element;
    // Pas les fenêtres ouvertes par-dessus (rendues ailleurs, mais dont les événements remontent ici)
    if (target.closest('[data-slot="dialog-content"]') !== event.currentTarget)
      return;
    if (!target.closest(DRAG_ZONE) || target.closest(INTERACTIVE)) return;
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || event.pointerId !== state.pointerId) return;
    const elapsed = event.timeStamp - state.lastTime;
    if (elapsed > 0) state.velocity = (event.clientY - state.lastY) / elapsed;
    state.lastY = event.clientY;
    state.lastTime = event.timeStamp;
    // Vers le haut, le volet est déjà à sa hauteur : il ne monte pas plus
    moveSheet(Math.max(0, event.clientY - state.startY), false);
  };

  const endDrag = (
    event: React.PointerEvent<HTMLDivElement>,
    cancelled: boolean
  ) => {
    const state = drag.current;
    if (!state || event.pointerId !== state.pointerId) return;
    drag.current = null;
    const distance = Math.max(0, event.clientY - state.startY);
    const velocity =
      event.timeStamp - state.lastTime > VELOCITY_TIMEOUT_MS
        ? 0
        : state.velocity;
    const height = sheetRef.current?.offsetHeight ?? 0;
    // Fermée, la fenêtre glisse hors de l'écran depuis là où le doigt l'a laissée (animation de sortie)
    if (
      !cancelled &&
      shouldDismissSheet({ distance, height, velocity }) &&
      requestClose()
    )
      return;
    moveSheet(0, distance > 0);
  };

  return {
    sheetRef: attachSheet,
    overlayRef,
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (event: React.PointerEvent<HTMLDivElement>) =>
        endDrag(event, false),
      onPointerCancel: (event: React.PointerEvent<HTMLDivElement>) =>
        endDrag(event, true),
    },
  };
}

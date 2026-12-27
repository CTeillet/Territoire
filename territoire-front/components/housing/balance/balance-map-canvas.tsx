"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  BALANCE_FILL,
  BALANCE_HATCH,
  BALANCE_SELECTED,
  BalanceGeoJson,
  balanceHatch,
  balanceMapStyle,
  balanceSelected,
} from "@/lib/housing-balance-map";
import { FLAT_MAP, mapLocale } from "@/lib/housing-map";
import { loadIgnStyle } from "@/lib/ign-plan";
import { MapBounds } from "@/models/housing-map";
import { PlanTheme } from "@/models/plan-theme";

const LOCALE = {
  ...mapLocale("Carte des écarts"),
  "CooperativeGesturesHandler.WindowsHelpText":
    "Ctrl + molette pour zoomer sur la carte",
  "CooperativeGesturesHandler.MacHelpText":
    "⌘ + défilement pour zoomer sur la carte",
  "CooperativeGesturesHandler.MobileHelpText":
    "Deux doigts pour déplacer la carte",
};
const FIT = { padding: 24, maxZoom: 16 };

/** Carte MapLibre des écarts : elle suit ses propriétés sans être recréée. */
export default function BalanceMapCanvas({
  content,
  bounds,
  themes,
  selectedId,
  onSelect,
}: {
  content: BalanceGeoJson;
  /** À cadrer ; un nouvel objet recadre. */
  bounds: MapBounds;
  themes: readonly PlanTheme[];
  selectedId: string | null;
  onSelect: (territoryId: string | null) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MaplibreMap | null>(null);
  const latest = useRef({ content, bounds, onSelect });
  useEffect(() => {
    latest.current = { content, bounds, onSelect };
  });
  /** Dernière emprise cadrée. */
  const fitted = useRef<MapBounds | null>(null);

  useEffect(() => {
    let cancelled = false;
    let created: MaplibreMap | null = null;
    (async () => {
      const [{ default: maplibregl }, plan] = await Promise.all([
        import("@/lib/maplibre"),
        loadIgnStyle().catch((error) => {
          console.error("Plan IGN indisponible", error);
          return null;
        }),
      ]);
      if (cancelled || !container.current) return;
      const { content, bounds } = latest.current;
      fitted.current = bounds;
      const map = new maplibregl.Map({
        container: container.current,
        style: balanceMapStyle(plan, themes, content),
        bounds,
        fitBoundsOptions: FIT,
        ...FLAT_MAP,
        // La carte est au milieu d'une longue page : elle ne doit pas retenir le défilement
        cooperativeGestures: true,
        locale: LOCALE,
      });
      created = map;
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      map.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        "bottom-right"
      );
      map.on("styleimagemissing", ({ id }) => {
        if (id === BALANCE_HATCH && !map.hasImage(id))
          map.addImage(id, balanceHatch());
      });
      map.on("click", ({ point }) => {
        const [found] = map.queryRenderedFeatures(point, {
          layers: [BALANCE_FILL],
        });
        latest.current.onSelect(found?.properties.id ?? null);
      });
      map.on("mouseenter", BALANCE_FILL, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", BALANCE_FILL, () => {
        map.getCanvas().style.cursor = "";
      });
      map.on("load", () => {
        if (!cancelled) setMap(map);
      });
    })();
    return () => {
      cancelled = true;
      setMap(null);
      created?.remove();
    };
  }, [themes]);

  useEffect(() => {
    if (!map) return;
    for (const [id, data] of Object.entries(content))
      map.getSource<GeoJSONSource>(id)?.setData(data);
  }, [map, content]);

  useEffect(() => {
    if (!map || fitted.current === bounds) return;
    fitted.current = bounds;
    map.fitBounds(bounds, { ...FIT, duration: 600 });
  }, [map, bounds]);

  useEffect(() => {
    map?.setFilter(BALANCE_SELECTED, balanceSelected(selectedId));
  }, [map, selectedId]);

  return <div ref={container} className="size-full" />;
}

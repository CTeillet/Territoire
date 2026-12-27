"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { HousingConstructionLine } from "@/components/housing/housing-breakdown";
import {
  CONSTRUCTION_LAYERS,
  reliefImages,
  reliefLayers,
  reliefStyle,
} from "@/lib/housing-building-relief";
import {
  boundsOf,
  COOPERATIVE_LOCALE,
  FLAT_MAP,
  mapLocale,
  MAX_PITCH,
  RELIEF_PITCH,
} from "@/lib/housing-map";
import { loadIgnStyle } from "@/lib/ign-plan";
import { useMapThemes } from "@/lib/map-themes";
import { HousingGroupDetail } from "@/models/housing";
import { HousingMapTerritory } from "@/models/housing-map";

/** Bâtiment en relief : chaque construction à sa hauteur, que l'on touche pour en voir le détail. */
export default function HousingBuildingRelief({
  detail,
}: {
  detail: HousingGroupDetail;
}) {
  const { constructions } = detail.breakdown;
  const themes = useMapThemes("TERRITORY");
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MaplibreMap | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Une correction enregistrée renvoie la fiche, pas d'autres constructions : la carte n'est pas recréée
  const latest = useRef(detail);
  useEffect(() => {
    latest.current = detail;
  });

  useEffect(() => {
    if (!themes) return;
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
      const map = new maplibregl.Map({
        container: container.current,
        style: reliefStyle(plan, themes, latest.current),
        bounds: boundsOf(
          latest.current.geometry as HousingMapTerritory["geometry"]
        ),
        fitBoundsOptions: { padding: 60, maxZoom: 18.5 },
        ...FLAT_MAP,
        pitch: RELIEF_PITCH,
        maxPitch: MAX_PITCH,
        pitchWithRotate: true,
        dragRotate: true,
        touchPitch: true,
        // La carte est au milieu d'une longue page
        cooperativeGestures: true,
        locale: {
          ...mapLocale("Bâtiment en relief"),
          ...COOPERATIVE_LOCALE,
        },
      });
      created = map;
      map.addControl(new maplibregl.NavigationControl(), "bottom-right");
      map.on("style.load", () => {
        for (const [id, image] of Object.entries(reliefImages()))
          map.addImage(id, image);
      });
      map.on("click", ({ point }) => {
        const [found] = map.queryRenderedFeatures(point, {
          layers: CONSTRUCTION_LAYERS,
        });
        setSelectedId(found?.properties.id ?? null);
      });
      for (const layer of CONSTRUCTION_LAYERS) {
        map.on("mouseenter", layer, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layer, () => {
          map.getCanvas().style.cursor = "";
        });
      }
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
    for (const { id, paint } of reliefLayers(selectedId))
      for (const [name, value] of Object.entries(paint ?? {}))
        // Sans effet sur une valeur qui n'a pas changé
        map.setPaintProperty(
          id,
          name as Parameters<MaplibreMap["setPaintProperty"]>[1],
          value
        );
  }, [map, selectedId]);

  const selected = constructions.find(({ id }) => id === selectedId);
  return (
    <div className="space-y-2">
      <div className="h-[50svh] w-full overflow-hidden rounded-xl border md:h-[460px]">
        <div ref={container} className="size-full" />
      </div>
      <div aria-live="polite" className="text-sm">
        {selected ? (
          <ul>
            <HousingConstructionLine item={selected} />
          </ul>
        ) : (
          <p className="text-muted-foreground">
            Touchez une construction pour voir sa hauteur et ses logements.
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {constructions.some(({ fictiveHeight }) => fictiveHeight) &&
          "Rayé : hauteur supposée, faute de mesure. "}
        {constructions.some(({ height }) => height === null) &&
          "À plat : hauteur inconnue. "}
        Tournez la carte à deux doigts et inclinez-la à trois, ou avec le bouton
        droit de la souris.
      </p>
    </div>
  );
}

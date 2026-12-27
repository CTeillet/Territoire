"use client";

import { useEffect, useRef, useState } from "react";
import type {
  GeoJSONSource,
  Map as MaplibreMap,
  StyleSpecification,
  VectorTileSource,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  backgroundVisibility,
  boundsOfPoints,
  BUILDING_TARGETS,
  buildingFilter,
  HATCH_IMAGE,
  hatchImage,
  housingGeoJson,
  housingLayers,
  HousingMapEmphasis,
  housingMapStyle,
  SELECTED_LAYER,
  selectedFilter,
  TERRITORIES_FILL,
  TILE_PROTOCOL,
  territoryMask,
  tileApiUrl,
  tileUrl,
} from "@/lib/housing-map";
import { loadIgnStyle, MAP_MAX_ZOOM } from "@/lib/ign-plan";
import { HousingFilter } from "@/models/housing";
import {
  HousingMapBackground,
  HousingMapCamera,
  HousingMapCategory,
  HousingMapData,
  HousingMapLayer,
  HousingMapSelection,
  HousingMapTerritory,
  MapBounds,
} from "@/models/housing-map";
import { PlanTheme } from "@/models/plan-theme";
import { authFetch } from "@/utils/auth-fetch";

const ATTRIBUTION =
  '&copy; <a href="https://www.ign.fr/">IGN</a> – BDNB, CSTB (Licence Ouverte 2.0)';
const LOCALE = {
  "NavigationControl.ZoomIn": "Zoomer",
  "NavigationControl.ZoomOut": "Dézoomer",
  "AttributionControl.ToggleAttribution": "Afficher les sources",
  "Map.Title": "Carte des bâtiments",
};
/** Marge autour de ce que l'on cadre, en pixels. */
const PADDING = 40;
/** Largeur à partir de laquelle les panneaux encadrent la carte ; en dessous, la fiche est en bas. */
const WIDE = 900;

/** Marges qui laissent ce que l'on cadre à côté des panneaux : légende à droite, bâtiment choisi à gauche ou en bas. */
function margins(element: HTMLElement, building: boolean) {
  const { clientWidth, clientHeight } = element;
  const wide = clientWidth >= WIDE;
  return {
    top: PADDING,
    right: wide ? 320 : PADDING,
    bottom: building && !wide ? clientHeight * 0.55 : PADDING,
    left: building && wide ? 410 : PADDING,
  };
}

const focusOptions = (element: HTMLElement) => ({
  padding: margins(element, true),
  maxZoom: 18,
});

export interface HousingMapFocus {
  bounds: MapBounds;
}

/** Carte MapLibre : elle suit ses propriétés sans être recréée, même si l'estimation change. */
export default function HousingMapCanvas({
  data,
  themes,
  background,
  layers,
  categories,
  filter,
  pendingOnly,
  territory,
  selectedId,
  camera,
  focus,
  onSelect,
  onTerritory,
  onCamera,
  onPlanError,
}: {
  data: HousingMapData;
  themes: readonly PlanTheme[];
  background: HousingMapBackground;
  layers: readonly HousingMapLayer[];
  /** États montrés. */
  categories: readonly HousingMapCategory[];
  filter: HousingFilter;
  /** Mode « À traiter » : le reste est estompé. */
  pendingOnly: boolean;
  /** Territoire mis en évidence. */
  territory: HousingMapTerritory | null;
  selectedId: string | null;
  /** Où ouvrir la carte ; ensuite, elle seule sait où elle est. */
  camera: HousingMapCamera | null;
  /** À cadrer ; un nouvel objet recadre, même au même endroit. */
  focus: HousingMapFocus | null;
  onSelect: (selection: HousingMapSelection | null) => void;
  /** Territoire touché en vue large. */
  onTerritory: (territory: HousingMapTerritory) => void;
  onCamera: (camera: HousingMapCamera) => void;
  /** Plan IGN injoignable : seules les photographies peuvent servir de fond. */
  onPlanError: () => void;
}) {
  const { minZoom } = data;
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{
    map: MaplibreMap;
    style: StyleSpecification;
  } | null>(null);
  const props = { data, camera, focus };
  const events = { onSelect, onTerritory, onCamera, onPlanError };
  const latest = useRef({ ...props, ...events });
  useEffect(() => {
    latest.current = { ...props, ...events };
  });
  /** Estimation dessinée. */
  const drawn = useRef("");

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
      const { data, camera, focus, onPlanError } = latest.current;
      if (!plan) onPlanError();
      drawn.current = data.version;
      maplibregl.addProtocol(TILE_PROTOCOL, async ({ url }, { signal }) => {
        const response = await authFetch(tileApiUrl(url), { signal });
        if (!response.ok) throw new Error(`Tuile refusée (${response.status})`);
        return { data: await response.arrayBuffer() };
      });
      const style = housingMapStyle(plan, themes, data);
      const inService = data.territories.filter(({ business }) => !business);
      const map = new maplibregl.Map({
        container: container.current,
        style,
        ...(focus
          ? {
              bounds: focus.bounds,
              fitBoundsOptions: focusOptions(container.current),
            }
          : (camera ??
            (inService.length > 0 && {
              bounds: boundsOfPoints(inService.map(({ label }) => label)),
              fitBoundsOptions: { padding: margins(container.current, false) },
            }))),
        maxZoom: MAP_MAX_ZOOM,
        // Vue à plat, nord en haut : à lever pour une vue en relief
        maxPitch: 0,
        pitchWithRotate: false,
        dragRotate: false,
        touchPitch: false,
        attributionControl: { customAttribution: ATTRIBUTION },
        locale: LOCALE,
      });
      created = map;
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      map.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        "bottom-right"
      );
      map.addControl(new maplibregl.ScaleControl(), "bottom-left");
      map.on("styleimagemissing", ({ id }) => {
        if (id === HATCH_IMAGE && !map.hasImage(id))
          map.addImage(id, hatchImage());
      });
      map.on("click", ({ point }) => {
        const at = (ids: string[]) =>
          map.queryRenderedFeatures(point, {
            layers: ids.filter((id) => map.getLayer(id)),
          })[0];
        const building = at(BUILDING_TARGETS);
        if (building) {
          const { id, category, reliability } = building.properties;
          latest.current.onSelect({
            id,
            category,
            reliability: reliability ?? null,
          });
          return;
        }
        latest.current.onSelect(null);
        // Vue large, où les bâtiments ne se voient pas encore : c'est un territoire que l'on touche
        const { data, onTerritory } = latest.current;
        if (map.getZoom() >= data.minZoom) return;
        const territoryId = at([TERRITORIES_FILL])?.properties.id;
        const territory = data.territories.find(({ id }) => id === territoryId);
        if (territory) onTerritory(territory);
      });
      map.on("moveend", () => {
        const { lng, lat } = map.getCenter();
        latest.current.onCamera({ center: [lng, lat], zoom: map.getZoom() });
      });
      for (const layer of BUILDING_TARGETS) {
        map.on("mouseenter", layer, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layer, () => {
          map.getCanvas().style.cursor = "";
        });
      }
      map.on("load", () => {
        if (!cancelled) setReady({ map, style });
      });
    })();
    return () => {
      cancelled = true;
      setReady(null);
      created?.remove();
    };
  }, [themes]);

  // Autre version des tuiles : aucune de celles gardées par le navigateur ne ressert
  useEffect(() => {
    if (!ready || drawn.current === data.version) return;
    drawn.current = data.version;
    const { map } = ready;
    map
      .getSource<VectorTileSource>("batiments")
      ?.setTiles([tileUrl(data.version)]);
    for (const [id, content] of Object.entries(
      housingGeoJson(data.territories)
    ))
      map.getSource<GeoJSONSource>(id)?.setData(content);
  }, [ready, data]);

  useEffect(() => {
    if (!ready) return;
    for (const { id, visible } of backgroundVisibility(ready.style, background))
      ready.map.setLayoutProperty(
        id,
        "visibility",
        visible ? "visible" : "none"
      );
  }, [ready, background]);

  useEffect(() => {
    if (!ready) return;
    for (const { group, filter: own, layer } of housingLayers(minZoom)) {
      if (group)
        ready.map.setLayoutProperty(
          layer.id,
          "visibility",
          layers.includes(group) ? "visible" : "none"
        );
      if (own)
        ready.map.setFilter(layer.id, buildingFilter(own, categories, filter));
    }
  }, [ready, minZoom, layers, categories, filter]);

  const territoryId = territory?.id ?? null;
  useEffect(() => {
    if (!ready) return;
    const emphasis: HousingMapEmphasis = { pendingOnly, territoryId };
    for (const { layer } of housingLayers(minZoom, emphasis))
      for (const [name, value] of Object.entries(layer.paint ?? {}))
        // Sans effet sur une valeur qui n'a pas changé
        ready.map.setPaintProperty(
          layer.id,
          name as Parameters<MaplibreMap["setPaintProperty"]>[1],
          value
        );
  }, [ready, minZoom, pendingOnly, territoryId]);

  useEffect(() => {
    ready?.map
      .getSource<GeoJSONSource>("masque")
      ?.setData(territoryMask(territory));
  }, [ready, territory]);

  useEffect(() => {
    ready?.map.setFilter(SELECTED_LAYER, selectedFilter(selectedId));
  }, [ready, selectedId]);

  useEffect(() => {
    if (!ready || !focus) return;
    ready.map.fitBounds(focus.bounds, {
      ...focusOptions(ready.map.getContainer()),
      duration: 800,
    });
  }, [ready, focus]);

  return <div ref={container} className="size-full" />;
}

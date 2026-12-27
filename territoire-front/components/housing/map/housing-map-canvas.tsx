"use client";

import { useEffect, useRef, useState } from "react";
import type {
  GeoJSONSource,
  IControl,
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
  FLAT_MAP,
  HATCH_IMAGE,
  hatchImage,
  housingGeoJson,
  housingLayers,
  HousingMapEmphasis,
  housingMapStyle,
  mapLocale,
  MAX_PITCH,
  RELIEF_PITCH,
  RELIEF_ZOOM,
  stripesImage,
  SELECTED_LAYER,
  selectedFilter,
  TERRITORIES_FILL,
  TILE_PROTOCOL,
  territoryMask,
  tileApiUrl,
  tileUrl,
} from "@/lib/housing-map";
import { loadIgnStyle } from "@/lib/ign-plan";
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
  relief,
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
  /** Vue en relief : carte inclinée, que l'on peut tourner. */
  relief: boolean;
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
    compass: IControl;
  } | null>(null);
  /** Trop loin pour le relief. */
  const [far, setFar] = useState(false);
  const props = { data, camera, focus, relief };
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
      const { data, camera, focus, relief, onPlanError } = latest.current;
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
        pitch: relief ? camera?.pitch || RELIEF_PITCH : 0,
        bearing: relief ? (camera?.bearing ?? 0) : 0,
        ...FLAT_MAP,
        maxPitch: MAX_PITCH,
        pitchWithRotate: true,
        locale: mapLocale("Carte des bâtiments"),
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
        const image = id === HATCH_IMAGE ? hatchImage() : stripesImage(id);
        if (image && !map.hasImage(id)) map.addImage(id, image);
      });
      const measure = () => setFar(map.getZoom() < RELIEF_ZOOM);
      map.on("zoom", measure);
      map.on("click", ({ point }) => {
        const at = (ids: string[]) =>
          map.queryRenderedFeatures(point, {
            layers: ids.filter((id) => map.getLayer(id)),
          })[0];
        const building = at(BUILDING_TARGETS);
        if (building) {
          const {
            id,
            building: group,
            category,
            reliability,
          } = building.properties;
          latest.current.onSelect({
            // Une construction donne le bâtiment dont elle fait partie
            id: group ?? id,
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
        latest.current.onCamera({
          center: [lng, lat],
          zoom: map.getZoom(),
          pitch: map.getPitch(),
          bearing: map.getBearing(),
        });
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
        if (cancelled) return;
        // Au loin aussi, les constructions : elles ne sont que dans les tuiles les plus précises
        map.setSourceTileLodParams(1, MAX_PITCH, "batiments");
        measure();
        setReady({
          map,
          style,
          compass: new maplibregl.NavigationControl({ showZoom: false }),
        });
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
    for (const { group, relief: volume, filter: own, layer } of housingLayers(
      minZoom
    )) {
      if (group)
        ready.map.setLayoutProperty(
          layer.id,
          "visibility",
          layers.includes(group) && (relief || !volume) ? "visible" : "none"
        );
      if (own)
        ready.map.setFilter(layer.id, buildingFilter(own, categories, filter));
    }
  }, [ready, minZoom, layers, categories, filter, relief]);

  useEffect(() => {
    if (!ready || !relief) return;
    const { map, compass } = ready;
    const gestures = [map.dragRotate, map.touchPitch];
    gestures.forEach((gesture) => gesture.enable());
    map.touchZoomRotate.enableRotation();
    map.keyboard.enableRotation();
    map.addControl(compass, "bottom-right");
    if (map.getPitch() === 0) map.easeTo({ pitch: RELIEF_PITCH });
    return () => {
      gestures.forEach((gesture) => gesture.disable());
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      map.removeControl(compass);
      map.easeTo({ pitch: 0, bearing: 0 });
    };
  }, [ready, relief]);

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

  return (
    <>
      <div ref={container} className="size-full" />
      {relief && far && (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-0 top-15 mx-auto w-fit rounded-md border bg-background px-3 py-1.5 text-sm shadow-md"
        >
          Zoomez pour voir le relief
        </p>
      )}
    </>
  );
}

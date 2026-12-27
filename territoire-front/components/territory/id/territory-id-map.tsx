"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  GeoJSON,
  LayerGroup,
  LayersControl,
  MapContainer,
  Pane,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { toast } from "sonner";
import { apiErrorMessage } from "@/utils/api-error";
import {
  LatLng,
  LatLngBoundsExpression,
  Layer,
  LeafletEvent,
  Map,
  Path,
  PathOptions,
  Polygon as DrawnPolygon,
} from "leaflet";
import {
  PolygonProperties,
  Territory,
  TerritoryFeature,
} from "@/models/territory";
import {
  Feature,
  FeatureCollection,
  MultiPolygon,
  Polygon,
  Position,
} from "geojson";
import { GeomanControl } from "@/components/territory/id/geoman-controls";
import {
  fetchTerritories,
  fetchTerritoryById,
} from "@/store/slices/territory-slice";
import { useAppDispatch, useAppSelector } from "@/store/store";
import { authFetch } from "@/utils/auth-fetch";
import MapUpdater from "@/components/territory/map-updater";
import { MapBackground } from "@/components/map/ign-base-layer";
import { useSidebar } from "@/components/ui/sidebar";
import { City } from "@/models/city";
import { HousingPreviewPanel } from "@/components/housing/housing-preview-panel";
import { useHousingPreview } from "@/hooks/use-housing-preview";
import {
  HOUSING_PREVIEW_COLOR,
  HousingPreviewRequest,
  previewGroup,
} from "@/models/housing";
import { canDrawBlocks } from "@/models/role";
import { MAP_MAX_ZOOM } from "@/lib/ign-plan";

type DrawnLayer = DrawnPolygon;

/** Pâté qui attend une confirmation : dessiné, ou à supprimer. */
type Pending =
  | { kind: "draft"; layer: DrawnLayer }
  | { kind: "removal"; blockId: string; layer: Path };

/** Points du tracé [lng, lat] ; null sous trois points. Une ligne tant qu'il est ouvert, un polygone ensuite. */
const ringOf = (layer: DrawnLayer): number[][] | null => {
  const points = layer.getLatLngs().flat(2) as LatLng[];
  return points.length < 3 ? null : points.map(({ lng, lat }) => [lng, lat]);
};

const blockStyle: PathOptions = { color: "blue" };
const removedBlockStyle: PathOptions = { color: "#dc2626" };

/**
 * Gris neutre, pour que seul le territoire affiché ressorte. Un gris clair à bordure fine ne se voyait pas : les
 * territoires d'une ville se touchent, le voile couvrait toute la carte et les bordures se confondaient avec les rues.
 * D'où une bordure foncée en pointillés, que les rues n'ont pas.
 */
const otherTerritoryStyle: PathOptions = {
  color: "#4b5563",
  weight: 2,
  dashArray: "6 4",
  fillColor: "#6b7280",
  fillOpacity: 0.3,
};

/** Nom d'un autre territoire au survol (textContent : le nom est une saisie utilisateur, jamais interprétée en HTML). */
const onEachOtherTerritory = (feature: TerritoryFeature, layer: Layer) => {
  const label = document.createElement("span");
  label.textContent = feature.properties.name;
  layer.bindTooltip(label, { sticky: true });
};

const TerritoryMap = ({
  territory,
  city,
}: {
  territory: Territory;
  city: City;
}) => {
  const mapRef = useRef<Map | null>(null);
  const dispatch = useAppDispatch();
  const sidebar = useSidebar();

  // Contour et pâtés du territoire, lus dans son GeoJSON
  const geojson = territory.geojson;
  const geoJsonData = useMemo(() => {
    if (!geojson) return null;
    try {
      return JSON.parse(geojson) as FeatureCollection<
        Polygon | MultiPolygon,
        PolygonProperties
      >;
    } catch (error) {
      console.error("❌ Erreur lors de la conversion de `geojson` :", error);
      return null;
    }
  }, [geojson]);

  const cityCenter: LatLngBoundsExpression = useMemo(() => {
    return [
      [city.center.latitude, city.center.longitude],
      [city.center.latitude, city.center.longitude],
    ];
  }, [city]);

  /** Emprise [[latMin, lngMin], [latMax, lngMax]] de points GeoJSON ([lng, lat]). */
  const toLatLngBounds = (points: Position[]): LatLngBoundsExpression => {
    let minLat = Infinity,
      minLng = Infinity;
    let maxLat = -Infinity,
      maxLng = -Infinity;

    for (const [lng, lat] of points) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }

    return [
      [minLat, minLng],
      [maxLat, maxLng],
    ];
  };

  const blockFeatures = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features:
        geoJsonData?.features?.filter(
          (feature) => feature.properties?.type === "BLOCK"
        ) ?? [],
    }),
    [geoJsonData]
  );

  const [geoJsonKey, setGeoJsonKey] = useState(0);

  // Tous les territoires, pour situer celui-ci parmi les autres : ceux de la liste s'ils sont déjà chargés
  const allTerritories = useAppSelector(
    (state) => state.territories.territoriesGeojson
  );

  useEffect(() => {
    if (!allTerritories) {
      dispatch(fetchTerritories());
    }
  }, [dispatch, allTerritories]);

  const otherTerritories = useMemo(
    () =>
      allTerritories && {
        ...allTerritories,
        features: allTerritories.features.filter(
          (feature) => feature.properties.id !== territory.id
        ),
      },
    [allTerritories, territory.id]
  );

  const concaveHullFeature = useMemo(
    () =>
      ({
        type: "FeatureCollection",
        features:
          geoJsonData?.features?.filter(
            (feature) => feature.properties.type === "CONCAVE_HULL"
          ) || [],
      }) as FeatureCollection<MultiPolygon, PolygonProperties>, // 🔹 Ajout du cast explicite
    [geoJsonData?.features]
  );

  // Tous les points de l'anneau extérieur de chaque polygone du contour (MultiPolygon)
  const concaveHullCoords = useMemo(
    () =>
      concaveHullFeature.features.flatMap((feature) =>
        feature.geometry.coordinates.flatMap((polygon) => polygon[0] ?? [])
      ),
    [concaveHullFeature]
  );

  const bounds: LatLngBoundsExpression = useMemo(() => {
    if (concaveHullCoords.length > 0) {
      return toLatLngBounds(concaveHullCoords);
    }
    return cityCenter; // Utilisation des coordonnées par défaut
  }, [cityCenter, concaveHullCoords]);

  useEffect(() => {
    if (mapRef.current) {
      mapRef.current.fitBounds(bounds);
    }
  }, [territory.geojson, bounds, concaveHullCoords.length]);

  const canDraw = canDrawBlocks(
    useAppSelector((state) => state.auth.user?.role)
  );
  // Tracé en cours ou provisoire ; null tant qu'il n'a pas trois points
  const [ring, setRing] = useState<number[][] | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [saving, setSaving] = useState(false);
  // Lu par les gestionnaires Leaflet, posés une seule fois
  const busy = useRef(false);
  const drafted = useRef(false);

  const request = useMemo<HousingPreviewRequest | null>(() => {
    if (pending?.kind === "removal") return { removedBlockId: pending.blockId };
    return ring && { coordinates: [ring] };
  }, [pending, ring]);
  const { preview, error, loading } = useHousingPreview(territory.id, request);

  const previewBuildings = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: (preview?.buildings ?? []).flatMap((building) => {
        const group = previewGroup(building);
        return group
          ? [
              {
                type: "Feature" as const,
                geometry: building.geometry,
                properties: { color: HOUSING_PREVIEW_COLOR[group] },
              },
            ]
          : [];
      }),
    }),
    [preview]
  );

  const handleMapCreated = (map: Map) => {
    mapRef.current = map;
    map.on("pm:drawstart", handleDrawStart);
    map.on("pm:drawend", handleDrawEnd);
    map.on("pm:create", handleCreate);
  };

  const handleDrawStart = ({ workingLayer }: { workingLayer: Layer }) => {
    busy.current = true;
    const update = () => setRing(ringOf(workingLayer as DrawnLayer));
    workingLayer.on("pm:vertexadded", update);
    workingLayer.on("pm:vertexremoved", update);
  };

  /** Dessin abandonné, ou terminé : pm:create est alors déjà passé, et le tracé attend sa confirmation. */
  const handleDrawEnd = () => {
    if (drafted.current) return;
    busy.current = false;
    setRing(null);
  };

  /** Pâté fermé : provisoire et modifiable jusqu'à sa confirmation. */
  const handleCreate = ({ layer }: { layer: DrawnLayer }) => {
    if (!layer.getLatLngs) return;
    busy.current = true;
    drafted.current = true;
    layer.pm.enable({ allowSelfIntersection: false, snappable: false });
    layer.on("pm:edit", () => setRing(ringOf(layer)));
    setPending({ kind: "draft", layer });
    setRing(ringOf(layer));
  };

  const finish = () => {
    busy.current = false;
    drafted.current = false;
    setPending(null);
    setRing(null);
  };

  const cancel = () => {
    if (pending?.kind === "draft") pending.layer.remove();
    else pending?.layer.setStyle(blockStyle);
    finish();
  };

  const confirm = async () => {
    if (!pending) return;
    const adding = pending.kind === "draft";
    const url = `/api/territoires/${territory.id}/pate`;
    setSaving(true);
    try {
      const response = adding
        ? await authFetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ coordinates: [ringOf(pending.layer)] }),
          })
        : await authFetch(`${url}/${pending.blockId}`, { method: "DELETE" });
      if (!response.ok) {
        toast.error(
          await apiErrorMessage(
            response,
            adding
              ? "Impossible d'ajouter le pâté"
              : "Impossible de supprimer le pâté"
          )
        );
        return;
      }
      pending.layer.remove();
      finish();
      // Rafraîchir le territoire dans Redux pour récupérer la mise à jour
      dispatch(fetchTerritoryById(territory.id));
      setGeoJsonKey((prevKey) => prevKey + 1); // Force le re-render
    } catch {
      // Coupure réseau : le tracé reste en place pour réessayer
      toast.error("Serveur injoignable, réessayez");
    } finally {
      setSaving(false);
    }
  };

  const onEachBlock = (feature: Feature, layer: Layer) => {
    const blockId = feature.properties?.id;
    if (!canDraw || !blockId) return;
    layer.on("click", () => {
      // Un clic pendant un dessin y pose un point
      if (busy.current) return;
      busy.current = true;
      (layer as Path).setStyle(removedBlockStyle);
      setPending({ kind: "removal", blockId, layer: layer as Path });
    });
  };

  return (
    <div className="relative isolate">
      <MapContainer
        // @ts-expect-error ce code marche parfaitement alors que le type est incorrect
        whenReady={(event: LeafletEvent) =>
          handleMapCreated(event.target as Map)
        }
        ref={mapRef}
        bounds={bounds}
        maxZoom={MAP_MAX_ZOOM}
        style={{ zIndex: 0 }}
        className="h-[60svh] w-full overflow-hidden rounded-xl border shadow-sm md:h-[800px]"
      >
        <MapUpdater isSidebarOpen={sidebar.state === "expanded"} />{" "}
        {/* Ajout pour gérer la sidebar */}
        <MapBackground view="TERRITORY" />
        <LayersControl position="topright">
          {/* Couches spécifiques à l'application */}
          <LayersControl.Overlay name="Territoire" checked>
            <LayerGroup>
              <GeoJSON
                data={concaveHullFeature}
                style={{ color: "red", weight: 2, fillOpacity: 0.1 }}
              />
            </LayerGroup>
          </LayersControl.Overlay>

          <LayersControl.Overlay name="Pâtés" checked>
            <LayerGroup key={geoJsonKey}>
              <GeoJSON
                data={blockFeatures}
                style={blockStyle}
                onEachFeature={onEachBlock}
              />
            </LayerGroup>
          </LayersControl.Overlay>

          <LayersControl.Overlay name="Autres territoires" checked>
            {/* Volet sous celui des couches (z-index 400) : les autres territoires restent sous le territoire et ses
              pâtés, même réaffichés depuis le contrôle des couches */}
            <Pane name="autres-territoires" style={{ zIndex: 350 }}>
              <LayerGroup>
                {otherTerritories && (
                  <GeoJSON
                    data={otherTerritories}
                    style={otherTerritoryStyle}
                    onEachFeature={onEachOtherTerritory}
                  />
                )}
              </LayerGroup>
            </Pane>
          </LayersControl.Overlay>
        </LayersControl>
        {previewBuildings.features.length > 0 && (
          <GeoJSON
            // react-leaflet ne redessine pas des données changées
            key={JSON.stringify(
              preview?.buildings.map(({ id, after }) => [id, after])
            )}
            data={previewBuildings}
            style={(feature) => ({
              color: feature?.properties.color,
              weight: 2,
              fillOpacity: 0.5,
            })}
            interactive={false}
          />
        )}
        {canDraw && !pending && <GeomanControl position="topleft" oneBlock />}
      </MapContainer>
      {(pending || ring) && (
        <HousingPreviewPanel
          mode={pending?.kind ?? "drawing"}
          preview={preview}
          error={error}
          loading={loading}
          saving={saving}
          onConfirm={confirm}
          onCancel={cancel}
        />
      )}
    </div>
  );
};

export default TerritoryMap;

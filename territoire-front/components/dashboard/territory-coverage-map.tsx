"use client";

import dynamic from "next/dynamic";
import React, { useEffect, useMemo, useState } from "react";
import "leaflet/dist/leaflet.css";
import { Button } from "@/components/ui/button";
import { Maximize2, Minimize2, Loader2 } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import MapUpdater from "@/components/territory/map-updater";
import { MAP_HEIGHT_CLASSES } from "@/components/shared/map-height";
import { useAppDispatch, useAppSelector } from "@/store/store";
import { fetchTerritoryCoverageMap } from "@/store/slices/territory-statistics-slice";
import type { Feature, Geometry } from "geojson";
import { TerritoryCoverageProperties } from "@/models/territory";
import { geoJsonCenter } from "@/lib/geo";
import { MAP_MAX_ZOOM } from "@/lib/ign-plan";

const MapContainer = dynamic(
  () => import("react-leaflet").then((mod) => mod.MapContainer),
  { ssr: false }
);
// Fond : le Plan IGN vectoriel, avec les thèmes réglés pour cette carte (Paramètres > Cartes)
const MapBackground = dynamic(
  () =>
    import("@/components/map/ign-base-layer").then((mod) => mod.MapBackground),
  { ssr: false }
);
const GeoJSON = dynamic(
  () => import("react-leaflet").then((mod) => mod.GeoJSON),
  { ssr: false }
);

const defaultCenter: [number, number] = [48.695874, 2.367055];

interface TerritoryCoverageMapProps {
  startDate?: string;
  endDate?: string;
}

const TerritoryCoverageMap: React.FC<TerritoryCoverageMapProps> = ({
  startDate,
  endDate,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const sidebar = useSidebar();
  const dispatch = useAppDispatch();

  const { territoryCoverageGeojson, loadingCoverageMap } = useAppSelector(
    (state) => state.territoryStatistics
  );

  useEffect(() => {
    dispatch(fetchTerritoryCoverageMap({ startDate, endDate }));
  }, [dispatch, startDate, endDate]);

  const toggleExpand = () => {
    setIsExpanded(!isExpanded);
  };

  const center = useMemo(
    () => geoJsonCenter(territoryCoverageGeojson, defaultCenter),
    [territoryCoverageGeojson]
  );

  const getTerritoryStyle = (
    feature?: Feature<Geometry, TerritoryCoverageProperties>
  ) => {
    const parcouru = feature?.properties.parcouru;

    return {
      fillColor: parcouru ? "#22c55e" : "#ef4444", // green-500 : red-500
      color: "#ffffff",
      weight: 2,
      opacity: 1,
      fillOpacity: 0.6,
    };
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-4 text-sm bg-muted p-2 rounded-md">
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded-full bg-[#22c55e]"></div>
          <span>Parcouru</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded-full bg-[#ef4444]"></div>
          <span>Non parcouru</span>
        </div>
      </div>

      <div className="relative border rounded-xl overflow-hidden shadow-sm">
        {loadingCoverageMap && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <div className="flex flex-col items-center gap-2 bg-card p-4 rounded-lg shadow-lg border">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm font-medium">Chargement de la carte...</p>
            </div>
          </div>
        )}
        <div
          className={`w-full transition-all duration-500 ${MAP_HEIGHT_CLASSES[isExpanded ? "expanded" : "normal"]}`}
        >
          <MapContainer
            center={center}
            zoom={15}
            maxZoom={MAP_MAX_ZOOM}
            style={{ height: "100%", width: "100%", zIndex: 0 }}
          >
            <MapUpdater
              isSidebarOpen={sidebar.state === "expanded"}
              isExpanded={isExpanded}
            />
            <MapBackground view="DASHBOARD" />
            {territoryCoverageGeojson && (
              <GeoJSON
                key={`territory-coverage-${startDate}-${endDate}`}
                data={territoryCoverageGeojson}
                style={getTerritoryStyle}
              />
            )}
          </MapContainer>
        </div>

        <Button
          variant="outline"
          size="icon"
          className="absolute top-3 right-3 z-10 bg-background shadow-md"
          onClick={toggleExpand}
          title={isExpanded ? "Réduire la carte" : "Agrandir la carte"}
        >
          {isExpanded ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </Button>
      </div>
    </div>
  );
};

export default TerritoryCoverageMap;

"use client";

import dynamic from "next/dynamic";
import React, { useEffect, useMemo, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Feature, Geometry } from "geojson";
import { TerritoryType } from "@/models/territory-type";
import { CampaignMapProperties } from "@/models/campaign";
import { geoJsonCenter } from "@/lib/geo";
import { Button } from "@/components/ui/button";
import { Maximize2, Minimize2, Info, Loader2 } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import MapUpdater from "@/components/territory/map-updater";
import { useAppDispatch, useAppSelector } from "@/store/store";
import {
  fetchCampaignMap,
  clearCampaignMap,
} from "@/store/slices/campaign-slice";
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

// Types for styling
type ColorBy = "type" | "status";

interface CampaignMapProps {
  campaignId: string;
  remainingTerritoryIds: string[]; // Pass only IDs to avoid outdated geojson issues
}

const CampaignMap: React.FC<CampaignMapProps> = ({
  campaignId,
  remainingTerritoryIds,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [colorBy, setColorBy] = useState<ColorBy>("status");
  const sidebar = useSidebar();
  const dispatch = useAppDispatch();

  const { currentCampaignGeoJson, loadingMap } = useAppSelector(
    (state) => state.campaigns
  );

  useEffect(() => {
    // Clear the map data if it's for a different campaign (not easy to check here)
    // or just fetch if it's null
    if (!currentCampaignGeoJson) {
      dispatch(fetchCampaignMap(campaignId));
    }

    // Cleanup on unmount or campaignId change
    return () => {
      dispatch(clearCampaignMap());
    };
    // Chargé une fois par campagne : currentCampaignGeoJson est vidé au démontage, l'ajouter relancerait le chargement en boucle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, dispatch]);

  const remainingIds = useMemo(
    () => new Set(remainingTerritoryIds),
    [remainingTerritoryIds]
  );

  const toggleExpand = () => {
    setIsExpanded(!isExpanded);
  };

  const center = useMemo(
    () => geoJsonCenter(currentCampaignGeoJson, defaultCenter),
    [currentCampaignGeoJson]
  );

  const getTerritoryStyle = (
    feature?: Feature<Geometry, CampaignMapProperties>
  ) => {
    const isVisited = !remainingIds.has(feature?.properties.id ?? "");
    const type = feature?.properties.type;

    let fillColor = "#94a3b8"; // Default slate-400

    if (colorBy === "status") {
      fillColor = isVisited ? "#22c55e" : "#ef4444"; // green-500 : red-500
    } else {
      // Color by type
      if (type === TerritoryType.BUILDING) {
        fillColor = "#3b82f6"; // blue-500
      } else if (type === TerritoryType.HOUSE) {
        fillColor = "#f97316"; // orange-500
      }
    }

    return {
      fillColor,
      color: "#ffffff",
      weight: 2,
      opacity: 1,
      fillOpacity: isVisited && colorBy === "type" ? 0.3 : 0.6,
    };
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* La légende à côté détaille les couleurs : des libellés courts tiennent sur un téléphone */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">Colorier par :</span>
          <Button
            variant={colorBy === "status" ? "default" : "outline"}
            size="sm"
            aria-pressed={colorBy === "status"}
            onClick={() => setColorBy("status")}
          >
            Statut
          </Button>
          <Button
            variant={colorBy === "type" ? "default" : "outline"}
            size="sm"
            aria-pressed={colorBy === "type"}
            onClick={() => setColorBy("type")}
          >
            Type
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm bg-muted p-2 rounded-md">
          {colorBy === "status" ? (
            <>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-full bg-[#ef4444]"></div>
                <span>À faire</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-full bg-[#22c55e]"></div>
                <span>Utilisé</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-full bg-[#3b82f6]"></div>
                <span>Immeuble</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-full bg-[#f97316]"></div>
                <span>Pavillon</span>
              </div>
              <div className="flex items-center gap-1 ml-2 text-muted-foreground italic">
                <Info className="w-3 h-3" />
                <span>Opacité réduite = Déjà utilisé</span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="relative border rounded-xl overflow-hidden shadow-sm">
        {loadingMap && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <div className="flex flex-col items-center gap-2 bg-card p-4 rounded-lg shadow-lg border">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm font-medium">
                Chargement des données de la carte...
              </p>
            </div>
          </div>
        )}
        <div className="h-[60svh] w-full transition-all duration-500 md:h-[780px]">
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
            <MapBackground view="CAMPAIGN" />
            {currentCampaignGeoJson && (
              <GeoJSON
                key={`campaign-geojson-${colorBy}-${remainingTerritoryIds.length}`}
                data={currentCampaignGeoJson}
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

export default CampaignMap;

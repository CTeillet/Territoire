"use client";

import { useMemo } from "react";
import { geoJSON, Layer, PathOptions } from "leaflet";
import { GeoJSON, MapContainer } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { MapBackground } from "@/components/map/ign-base-layer";
import MapUpdater from "@/components/territory/map-updater";
import { useSidebar } from "@/components/ui/sidebar";
import { MAP_MAX_ZOOM } from "@/lib/ign-plan";
import { closeTerritories, HousingGroupDetail } from "@/models/housing";

const BUILDING: PathOptions = {
  color: "#b91c1c",
  weight: 3,
  fillColor: "#ef4444",
  fillOpacity: 0.45,
};
const TERRITORY: PathOptions = {
  color: "#1d4ed8",
  weight: 2,
  fillColor: "#3b82f6",
  fillOpacity: 0.1,
};
const BUSINESS: PathOptions = {
  color: "#4b5563",
  weight: 2,
  dashArray: "6 4",
  fillColor: "#6b7280",
  fillOpacity: 0.2,
};

/** Bâtiment et territoires autour ; nom affiché pour les plus concernés, au survol pour les autres. */
export default function HousingBuildingMap({
  detail,
}: {
  detail: HousingGroupDetail;
}) {
  const sidebar = useSidebar();
  const bounds = useMemo(
    () => geoJSON(detail.geometry).getBounds().pad(0.6),
    [detail.geometry]
  );
  const close = useMemo(
    () => new Set(closeTerritories(detail).map(({ id }) => id)),
    [detail]
  );
  return (
    <MapContainer
      bounds={bounds}
      maxZoom={MAP_MAX_ZOOM}
      style={{ zIndex: 0 }}
      className="h-[50svh] w-full overflow-hidden rounded-xl border md:h-[460px]"
    >
      <MapUpdater isSidebarOpen={sidebar.state === "expanded"} />
      <MapBackground view="TERRITORY" />
      {detail.territories.map((territory) => (
        <GeoJSON
          key={territory.id}
          data={territory.geometry}
          style={territory.business ? BUSINESS : TERRITORY}
          onEachFeature={(_, layer: Layer) => {
            // textContent : le nom est une saisie utilisateur, jamais interprétée en HTML
            const label = document.createElement("span");
            label.textContent = territory.name;
            layer.bindTooltip(
              label,
              close.has(territory.id)
                ? { permanent: true, direction: "center" }
                : { sticky: true }
            );
          }}
        />
      ))}
      <GeoJSON data={detail.geometry} style={BUILDING} interactive={false} />
    </MapContainer>
  );
}

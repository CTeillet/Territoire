import { createControlComponent } from "@react-leaflet/core";
import * as L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";

interface Props extends L.ControlOptions {
  position: L.ControlPosition;
  drawCircle?: boolean;
  oneBlock?: boolean;
}

const Geoman = L.Control.extend({
  options: {},
  map: null as L.Map | null,
  initialize(options: Props) {
    L.setOptions(this, options);
  },

  addTo(map: L.Map) {
    if (!map.pm) return;
    this.map = map;

    map.pm.addControls({
      ...this.options,
      drawMarker: false,
      drawCircleMarker: false,
      drawPolyline: false,
      drawCircle: false,
      drawRectangle: false,
      drawPolygon: true, // Seul le mode polygone est activé
      editMode: false,
      dragMode: false,
      cutPolygon: false,
      removalMode: false,
      drawText: false,
      rotateMode: false,
    });

    map.pm.setGlobalOptions({
      snappable: false,
      // Un tracé croisé serait refusé à l'enregistrement
      allowSelfIntersection: false,
    });
  },

  /** Retire les outils, par exemple pendant qu'un pâté dessiné attend sa confirmation. */
  remove() {
    this.map?.pm.removeControls();
    this.map = null;
    return this;
  },
});

const createGeomanInstance = (props: Props) => {
  return new Geoman(props);
};

export const GeomanControl = createControlComponent(createGeomanInstance);

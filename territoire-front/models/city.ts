export interface City {
  id: string;
  name: string;
  zipCode: string;
  colorHex?: string;
  /** Zones d'activités (« Commerces ») : territoires hors de l'estimation des logements. */
  business?: boolean;
  center: {
    latitude: number;
    longitude: number;
  };
}

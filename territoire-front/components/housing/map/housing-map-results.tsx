"use client";

import { useEffect, useState } from "react";
import { MapPinned } from "lucide-react";
import { CategorySwatch } from "@/components/housing/map/housing-map-legend";
import { searchHousingMap } from "@/lib/housing-api";
import { boundsOf } from "@/lib/housing-map";
import { filterBySearch } from "@/lib/search";
import {
  HOUSING_MAP_CATEGORIES,
  HousingMapPlace,
  HousingMapSelection,
  HousingMapTerritory,
  MapBounds,
} from "@/models/housing-map";

const DELAY_MS = 300;
const MIN_LENGTH = 3;
const MAX_TERRITORIES = 5;
const item =
  "flex w-full items-center gap-2 px-3 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted";

/** Territoires et adresses qui correspondent à la recherche ; en choisir un y mène. */
export function HousingMapResults({
  search,
  territories,
  onPick,
}: {
  search: string;
  territories: HousingMapTerritory[];
  onPick: (bounds: MapBounds, selection: HousingMapSelection | null) => void;
}) {
  const text = search.trim();
  const [found, setFound] = useState<{
    text: string;
    places: HousingMapPlace[];
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (text.length < MIN_LENGTH) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      searchHousingMap(text)
        .then((places) => {
          if (!cancelled) setFound({ text, places });
        })
        .catch((e: Error) => {
          if (!cancelled) setFound({ text, places: [], error: e.message });
        });
    }, DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text]);

  if (!text) return null;
  const named = filterBySearch(territories, text, ({ name }) => [name]).slice(
    0,
    MAX_TERRITORIES
  );
  const places = found?.text === text ? found.places : [];
  const message =
    text.length < MIN_LENGTH
      ? "Trois caractères au moins pour chercher une adresse."
      : found?.text !== text
        ? "Recherche..."
        : (found.error ??
          (places.length + named.length === 0
            ? "Aucun territoire ni bâtiment."
            : null));
  return (
    <div className="absolute inset-x-2 top-2 z-30 max-h-60 overflow-y-auto rounded-md border bg-popover md:right-auto md:w-96 text-sm text-popover-foreground shadow-md">
      <ul aria-label="Résultats de la recherche">
        {named.map((territory) => (
          <li key={territory.id}>
            <button
              type="button"
              className={item}
              onClick={() => onPick(boundsOf(territory.geometry), null)}
            >
              <MapPinned aria-hidden="true" className="size-5 shrink-0" />
              Territoire {territory.name}
              <span className="text-muted-foreground">({territory.city})</span>
            </button>
          </li>
        ))}
        {places.map((place) => (
          <li key={`${place.buildingId}-${place.label}`}>
            <button
              type="button"
              className={item}
              onClick={() =>
                onPick(place.bounds, {
                  id: place.buildingId,
                  category: place.category,
                  reliability: place.reliability,
                })
              }
            >
              <CategorySwatch category={place.category} />
              <span>
                {place.label}
                <span className="sr-only">
                  {" "}
                  ({HOUSING_MAP_CATEGORIES[place.category].label})
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {message && (
        <p role="status" className="px-3 py-2 text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  );
}

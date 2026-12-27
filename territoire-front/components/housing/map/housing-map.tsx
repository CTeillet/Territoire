"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Layers, Maximize2, Minimize2, TriangleAlert, X } from "lucide-react";
import { HousingMapFocus } from "@/components/housing/map/housing-map-canvas";
import { HousingMapLegend } from "@/components/housing/map/housing-map-legend";
import { HousingMapPanel } from "@/components/housing/map/housing-map-panel";
import { HousingMapResults } from "@/components/housing/map/housing-map-results";
import { EmptyState, LoadingState } from "@/components/shared/page-layout";
import { Button } from "@/components/ui/button";
import { isMobileViewport } from "@/hooks/use-mobile";
import { fetchHousingMap } from "@/lib/housing-api";
import { hasWebGL } from "@/lib/ign-plan";
import { useMapThemes } from "@/lib/map-themes";
import { cn } from "@/lib/utils";
import { HousingFilter } from "@/models/housing";
import {
  HOUSING_MAP_CATEGORIES,
  HOUSING_MAP_LAYERS,
  HousingMapBackground,
  HousingMapCategory,
  HousingMapData,
  HousingMapLayer,
  HousingMapSelection,
} from "@/models/housing-map";

const HousingMapCanvas = dynamic(
  () => import("@/components/housing/map/housing-map-canvas"),
  { ssr: false }
);

const card =
  "absolute z-10 overflow-y-auto rounded-md border bg-background p-3 shadow-md";

/**
 * Carte des bâtiments du contrôle des logements : légende qui filtre, fond au choix, bâtiment choisi et plein écran.
 * Le plein écran est celui de la page, pas du navigateur : l'iPhone ne l'accorde qu'aux vidéos.
 */
export function HousingMap({
  search,
  filter,
  toolbar,
}: {
  search: string;
  filter: HousingFilter;
  /** Recherche et filtre de la page, repris ici pour rester accessibles en plein écran. */
  toolbar: ReactNode;
}) {
  const [webgl] = useState(hasWebGL);
  const themes = useMapThemes("TERRITORIES");
  const [data, setData] = useState<HousingMapData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [background, setBackground] = useState<HousingMapBackground>("PLAN");
  const [planAvailable, setPlanAvailable] = useState(true);
  const [layers, setLayers] = useState(
    () => Object.keys(HOUSING_MAP_LAYERS) as HousingMapLayer[]
  );
  const [categories, setCategories] = useState(
    () => Object.keys(HOUSING_MAP_CATEGORIES) as HousingMapCategory[]
  );
  const [selection, setSelection] = useState<HousingMapSelection | null>(null);
  const [focus, setFocus] = useState<HousingMapFocus | null>(null);
  // Recherche dont un résultat a été choisi : la liste se referme jusqu'à la suivante
  const [picked, setPicked] = useState<string | null>(null);
  const [legend, setLegend] = useState(() => !isMobileViewport());
  const [expanded, setExpanded] = useState(false);
  const expandButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!webgl) return;
    let cancelled = false;
    fetchHousingMap()
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [webgl]);

  useEffect(() => {
    if (!expanded) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setExpanded(false);
      expandButton.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded]);

  if (!webgl || error) {
    return (
      <EmptyState
        icon={TriangleAlert}
        title="Carte indisponible"
        description={
          error ??
          "Cet appareil ne sait pas dessiner la carte. La liste donne les mêmes bâtiments à traiter."
        }
      />
    );
  }

  const select = (next: HousingMapSelection | null) => {
    setSelection(next);
    // Téléphone : la fiche et la légende ne tiennent pas ensemble
    if (next && isMobileViewport()) setLegend(false);
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-2",
        expanded &&
          "fixed inset-0 z-50 m-0! bg-background pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))]"
      )}
    >
      {toolbar}
      <div
        className={cn(
          "relative overflow-hidden rounded-xl border",
          expanded
            ? "min-h-0 flex-1" // Téléphone : au-dessus de la barre d'onglets
            : "h-[calc(100svh-27rem)] min-h-80 md:h-[700px]"
        )}
      >
        {data && themes ? (
          <HousingMapCanvas
            data={data}
            themes={themes}
            background={background}
            layers={layers}
            categories={categories}
            filter={filter}
            selectedId={selection?.id ?? null}
            focus={focus}
            onSelect={select}
            onPlanError={() => {
              setPlanAvailable(false);
              setBackground("PHOTOS");
            }}
          />
        ) : (
          <LoadingState message="Chargement de la carte..." />
        )}
        {data && search !== picked && (
          <HousingMapResults
            search={search}
            territories={data.territories}
            onPick={(bounds, next) => {
              setPicked(search);
              setFocus({ bounds });
              select(next);
            }}
          />
        )}
        <div className="absolute top-3 right-3 z-20 flex gap-2">
          <Button
            variant="outline"
            className="bg-background shadow-md dark:bg-background dark:hover:bg-accent"
            aria-expanded={legend}
            onClick={() => setLegend((open) => !open)}
          >
            {legend ? <X aria-hidden="true" /> : <Layers aria-hidden="true" />}
            Légende
          </Button>
          <Button
            ref={expandButton}
            variant="outline"
            size="icon"
            className="bg-background shadow-md dark:bg-background dark:hover:bg-accent"
            aria-label={expanded ? "Quitter le plein écran" : "Plein écran"}
            title={expanded ? "Quitter le plein écran" : "Plein écran"}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? (
              <Minimize2 aria-hidden="true" />
            ) : (
              <Maximize2 aria-hidden="true" />
            )}
          </Button>
        </div>
        {legend && data && (
          <div
            className={cn(
              card,
              "top-15 right-3 max-h-[calc(100%-9rem)] w-72 max-w-[calc(100%-1.5rem)]"
            )}
          >
            <HousingMapLegend
              counts={data.counts}
              background={background}
              planAvailable={planAvailable}
              onBackground={setBackground}
              layers={layers}
              onLayers={setLayers}
              categories={categories}
              onCategories={setCategories}
            />
          </div>
        )}
        {selection && (
          <div
            className={cn(
              card,
              "inset-x-2 bottom-2 max-h-[55%] md:inset-x-auto md:top-3 md:bottom-auto md:left-3 md:max-h-[calc(100%-5rem)] md:w-96"
            )}
          >
            <HousingMapPanel
              key={selection.id}
              selection={selection}
              onClose={() => setSelection(null)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

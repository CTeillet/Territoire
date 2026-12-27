"use client";

import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Maximize2,
  Minimize2,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { HousingMapFocus } from "@/components/housing/map/housing-map-canvas";
import { HousingMapLegend } from "@/components/housing/map/housing-map-legend";
import { HousingMapPanel } from "@/components/housing/map/housing-map-panel";
import { HousingMapResults } from "@/components/housing/map/housing-map-results";
import { EmptyState, LoadingState } from "@/components/shared/page-layout";
import { Button } from "@/components/ui/button";
import { isMobileViewport } from "@/hooks/use-mobile";
import { textLink } from "@/components/shared/tones";
import { fetchHousingMap, fetchHousingMapPlace } from "@/lib/housing-api";
import { boundsOf } from "@/lib/housing-map";
import {
  HousingMapTarget,
  readHousingMapState,
  saveHousingMapState,
} from "@/lib/housing-map-state";
import { HousingReviewState, reviewNeighbours } from "@/lib/housing-review";
import { hasWebGL } from "@/lib/ign-plan";
import { useMapThemes } from "@/lib/map-themes";
import { cn } from "@/lib/utils";
import { HousingFilter, HousingGroup } from "@/models/housing";
import {
  HousingMapData,
  HousingMapSelection,
  HousingMapTerritory,
  MapBounds,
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
  groups,
  review,
  target,
  onQueue,
  onChanged,
}: {
  search: string;
  filter: HousingFilter;
  /** Recherche et filtre de la page, repris ici pour rester accessibles en plein écran. */
  toolbar: ReactNode;
  /** Bâtiments du contrôle retenus par le filtre, dans l'ordre où on les parcourt. */
  groups: HousingGroup[];
  /** Parcours en cours au retour d'une fiche. */
  review: HousingReviewState | null;
  /** Bâtiment ou territoire que l'on vient voir. */
  target: HousingMapTarget | null;
  /** Bâtiments à parcourir, pour que les fiches suivent le même ordre. */
  onQueue: (ids: string[]) => void;
  /** L'estimation a changé pendant que la carte était ouverte. */
  onChanged: () => void;
}) {
  const [webgl] = useState(hasWebGL);
  const themes = useMapThemes("TERRITORIES");
  const [data, setData] = useState<HousingMapData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved] = useState(readHousingMapState);
  const [background, setBackground] = useState(saved.background);
  const [planAvailable, setPlanAvailable] = useState(true);
  const [layers, setLayers] = useState(saved.layers);
  const [categories, setCategories] = useState(saved.categories);
  const [pendingOnly, setPendingOnly] = useState(saved.pendingOnly);
  const [relief, setRelief] = useState(saved.relief);
  const [territoryId, setTerritoryId] = useState(
    target ? target.territoryId : saved.territoryId
  );
  const [selection, setSelection] = useState<HousingMapSelection | null>(null);
  const [focus, setFocus] = useState<HousingMapFocus | null>(null);
  // Recherche dont un résultat a été choisi, ou déjà là au retour d'une fiche : la liste reste fermée jusqu'à la suivante
  const [picked, setPicked] = useState(review || target ? search : null);
  const [legend, setLegend] = useState(
    () => saved.legend ?? !isMobileViewport()
  );
  const [expanded, setExpanded] = useState(!target && saved.expanded);
  const expandButton = useRef<HTMLButtonElement>(null);
  const camera = useRef(saved.camera);

  // Bâtiment à rouvrir : celui que l'on vient voir, sinon le dernier dont on a lu la fiche
  const [opening] = useState(() => {
    const id = target ? target.buildingId : (review?.last ?? saved.buildingId);
    return { id, target, moved: Boolean(target) || id !== saved.buildingId };
  });
  useEffect(() => {
    if (!webgl) return;
    let cancelled = false;
    const { id, target, moved } = opening;
    Promise.all([
      fetchHousingMap(),
      id
        ? fetchHousingMapPlace(id).catch((e: Error) => {
            if (target && !cancelled) toast.error(e.message);
            return null;
          })
        : null,
    ])
      .then(([result, place]) => {
        if (cancelled) return;
        setData(result);
        if (place) {
          setSelection({ ...place, id: place.buildingId });
          if (moved) setFocus({ bounds: place.bounds });
        } else if (target?.territoryId) {
          const territory = result.territories.find(
            (item) => item.id === target.territoryId
          );
          if (territory) setFocus({ bounds: boundsOf(territory.geometry) });
          else toast.error("Ce territoire n'a pas de contour sur la carte");
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [webgl, opening]);

  // Corrigé depuis un autre onglet, ou par quelqu'un d'autre : la carte se met à jour quand on y revient
  const version = data?.version;
  const selectedId = selection?.id ?? null;
  const changed = useRef(onChanged);
  useEffect(() => {
    changed.current = onChanged;
  });
  useEffect(() => {
    if (!version) return;
    let cancelled = false;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await fetchHousingMap();
        if (cancelled || next.version === version) return;
        const place = selectedId && (await fetchHousingMapPlace(selectedId));
        if (cancelled) return;
        setData(next);
        if (place) setSelection({ ...place, id: place.buildingId });
        changed.current();
      } catch (e) {
        // Hors ligne, par exemple : la carte reste comme elle est
        console.error("Carte non actualisée", e);
      }
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [version, selectedId]);

  const territory =
    data?.territories.find(({ id }) => id === territoryId) ?? null;
  const highlighted = territory?.id;
  const queue = useMemo(() => {
    const pending = new Map(data?.pending.map((item) => [item.id, item]));
    return groups
      .map(({ id }) => pending.get(id))
      .filter((item) => item !== undefined)
      .filter(
        (item) =>
          categories.includes(item.category) &&
          (!highlighted || item.territories.includes(highlighted))
      );
  }, [data, groups, categories, highlighted]);
  const queueIds = useMemo(() => queue.map(({ id }) => id), [queue]);
  const [trail] = useState(review?.ids ?? []);
  const around = reviewNeighbours(queueIds, selectedId, trail);

  const loaded = data !== null;
  useEffect(() => {
    if (loaded) onQueue(queueIds);
  }, [loaded, queueIds, onQueue]);

  const state = {
    background,
    layers,
    categories,
    pendingOnly,
    relief,
    territoryId,
    buildingId: selectedId,
    legend,
    expanded,
  };
  const save = () => saveHousingMapState({ ...state, camera: camera.current });
  // Pas avant l'ouverture : le bâtiment à rouvrir serait oublié
  useEffect(() => {
    if (loaded) save();
  });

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

  const goTo = (bounds: MapBounds, next: HousingMapSelection | null) => {
    setFocus({ bounds });
    select(next);
  };
  const highlight = (next: HousingMapTerritory) => {
    setTerritoryId(next.id);
    goTo(boundsOf(next.geometry), null);
  };
  const open = (id: string | null) => {
    const item = queue.find((candidate) => candidate.id === id);
    if (item) goTo(item.bounds, item);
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
      <div className="flex items-center gap-2">
        <Button
          variant={pendingOnly ? "default" : "outline"}
          size="sm"
          aria-pressed={pendingOnly}
          title="Estomper les bâtiments qui ne demandent rien"
          onClick={() => setPendingOnly((current) => !current)}
        >
          À traiter
        </Button>
        <Button
          variant={relief ? "default" : "outline"}
          size="sm"
          aria-pressed={relief}
          title="Montrer la hauteur des bâtiments"
          onClick={() => setRelief((current) => !current)}
        >
          Relief
        </Button>
        <span
          role="status"
          className="ml-auto text-sm text-muted-foreground tabular-nums"
        >
          {around.index >= 0
            ? `${around.index + 1} sur ${queue.length}`
            : `${queue.length} à traiter`}
        </span>
        <Button
          variant="outline"
          size="sm"
          aria-label="Bâtiment précédent"
          disabled={!around.previous}
          onClick={() => open(around.previous)}
        >
          <ChevronLeft aria-hidden="true" />
          <span className="hidden sm:inline">Précédent</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-label="Bâtiment suivant"
          disabled={!around.next}
          onClick={() => open(around.next)}
        >
          <span className="hidden sm:inline">Suivant</span>
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      <div
        className={cn(
          "relative overflow-hidden rounded-xl border",
          expanded
            ? "min-h-0 flex-1" // Téléphone : au-dessus de la barre d'onglets
            : "h-[calc(100svh-29.5rem)] min-h-80 md:h-[700px]"
        )}
      >
        {data && themes ? (
          <HousingMapCanvas
            data={data}
            themes={themes}
            background={planAvailable ? background : "PHOTOS"}
            layers={layers}
            categories={categories}
            filter={filter}
            pendingOnly={pendingOnly}
            relief={relief}
            territory={territory}
            selectedId={selectedId}
            camera={saved.camera}
            focus={focus}
            onSelect={select}
            onTerritory={highlight}
            onCamera={(next) => {
              camera.current = next;
              save();
            }}
            onPlanError={() => setPlanAvailable(false)}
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
              goTo(bounds, next);
            }}
            onTerritory={(next) => {
              setPicked(search);
              highlight(next);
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
              background={planAvailable ? background : "PHOTOS"}
              planAvailable={planAvailable}
              onBackground={setBackground}
              layers={layers}
              onLayers={setLayers}
              categories={categories}
              onCategories={setCategories}
              relief={relief}
            />
          </div>
        )}
        {territory && (
          <div className="absolute top-3 left-3 z-10 flex items-center gap-1 rounded-md border bg-background pl-3 text-sm shadow-md md:top-auto md:bottom-3 md:left-1/2 md:-translate-x-1/2">
            <Link href={`/territoires/${territory.id}`} className={textLink}>
              Territoire {territory.name}
            </Link>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Ne plus mettre ce territoire en évidence"
              onClick={() => setTerritoryId(null)}
            >
              <X aria-hidden="true" />
            </Button>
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
              key={`${selection.id}-${version}`}
              selection={selection}
              territories={data?.territories ?? []}
              territoryId={territoryId}
              onTerritory={setTerritoryId}
              onClose={() => setSelection(null)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

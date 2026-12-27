"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { X } from "lucide-react";
import { countText } from "@/components/housing/balance/balance-lists";
import { LoadingState } from "@/components/shared/page-layout";
import { textLink } from "@/components/shared/tones";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { fetchHousingMap } from "@/lib/housing-api";
import { BALANCE_GAP, RankedTerritory } from "@/lib/housing-balance";
import { balanceGeoJson } from "@/lib/housing-balance-map";
import { boundsOf, boundsOfPoints } from "@/lib/housing-map";
import { housingMapUrl } from "@/lib/housing-map-state";
import { hasWebGL } from "@/lib/ign-plan";
import { useMapThemes } from "@/lib/map-themes";
import { BALANCE_CATEGORY, BalanceCategory } from "@/models/housing-balance";
import { HousingMapTerritory, MapBounds } from "@/models/housing-map";

const BalanceMapCanvas = dynamic(
  () => import("@/components/housing/balance/balance-map-canvas"),
  { ssr: false }
);

const HATCH =
  "repeating-linear-gradient(45deg, #fff 0 1.5px, transparent 1.5px 4px)";

/** Couleurs de la carte, dont le fond reste clair même en mode sombre. */
function LegendItem({
  label,
  color,
  hatched = false,
}: {
  label: string;
  color: string;
  hatched?: boolean;
}) {
  return (
    <li className="flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className="size-3 shrink-0 rounded-sm border"
        style={{
          backgroundColor: color,
          backgroundImage: hatched ? HATCH : undefined,
        }}
      />
      {label}
    </li>
  );
}

/** Où sont les territoires trop petits ou trop grands. */
export function BalanceMap({
  ranked,
  selectedId,
  onSelect,
}: {
  ranked: RankedTerritory[];
  selectedId: string | null;
  onSelect: (territoryId: string | null) => void;
}) {
  const [webgl] = useState(hasWebGL);
  const themes = useMapThemes("TERRITORIES");
  const [shapes, setShapes] = useState<HousingMapTerritory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!webgl) return;
    let cancelled = false;
    fetchHousingMap()
      .then(({ territories }) => {
        if (!cancelled) setShapes(territories);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [webgl]);

  const content = useMemo(
    () => balanceGeoJson(ranked, shapes ?? []),
    [ranked, shapes]
  );
  // Une clé, pour ne recadrer que si d'autres territoires sont affichés, pas s'ils changent de couleur
  const shownIds = ranked.map(({ territory }) => territory.id).join();
  const bounds = useMemo<MapBounds | null>(() => {
    const ids = new Set(shownIds.split(","));
    const corners = (shapes ?? [])
      .filter(({ id }) => ids.has(id))
      .flatMap(({ geometry }) => {
        const [west, south, east, north] = boundsOf(geometry);
        return [
          [west, south],
          [east, north],
        ];
      });
    return corners.length > 0 ? boundsOfPoints(corners) : null;
  }, [shapes, shownIds]);
  const selected = ranked.find(({ territory }) => territory.id === selectedId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Carte des écarts</CardTitle>
        <CardDescription>
          Du bleu, plus petit que la référence, au rouge, plus grand. Touchez un
          territoire pour son détail.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!webgl || error ? (
          <p className="text-sm text-muted-foreground">
            {error ??
              "Cet appareil ne sait pas dessiner la carte. Les catégories ci-dessus ouvrent les mêmes territoires."}
          </p>
        ) : (
          <>
            <div className="relative h-[60svh] max-h-[560px] min-h-80 overflow-hidden rounded-xl border">
              {!shapes || !themes ? (
                <LoadingState message="Chargement de la carte..." />
              ) : bounds ? (
                <BalanceMapCanvas
                  content={content}
                  bounds={bounds}
                  themes={themes}
                  selectedId={selected ? selectedId : null}
                  onSelect={onSelect}
                />
              ) : (
                <p className="p-4 text-sm text-muted-foreground">
                  Aucun contour de territoire avec ces filtres.
                </p>
              )}
              {selected && (
                <SelectedTerritory
                  item={selected}
                  onClose={() => onSelect(null)}
                />
              )}
            </div>
            <ul
              aria-label="Légende de la carte des écarts"
              className="flex flex-wrap gap-x-4 gap-y-1 text-sm"
            >
              {(Object.keys(BALANCE_CATEGORY) as BalanceCategory[]).map(
                (category) => (
                  <LegendItem
                    key={category}
                    label={BALANCE_CATEGORY[category].label}
                    color={BALANCE_CATEGORY[category].color}
                    hatched={category === "TO_CONFIRM"}
                  />
                )
              )}
              <LegendItem label="Non classé" color="#ffffff" />
            </ul>
            <p className="text-xs text-muted-foreground">
              Hachures : le nombre est un minimum, des bâtiments ont un nombre
              inconnu.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function SelectedTerritory({
  item,
  onClose,
}: {
  item: RankedTerritory;
  onClose: () => void;
}) {
  const { territory, category, gap, percent, reference } = item;
  return (
    <div
      role="group"
      aria-label="Territoire choisi"
      className="absolute top-3 left-3 z-10 max-w-[calc(100%-1.5rem)] rounded-md border bg-background p-3 pr-11 text-sm shadow-md"
    >
      <p className="font-medium">
        {territory.name}{" "}
        <span className="font-normal text-muted-foreground">
          ({territory.city})
        </span>
      </p>
      <p>
        {territory.housing.housingCount === null
          ? "Nombre de logements inconnu"
          : `${countText(item)} logements`}
      </p>
      <p className="text-muted-foreground">
        {category
          ? `${BALANCE_CATEGORY[category].label}, ${Math.round(percent!)} % de ${Math.round(reference!).toLocaleString("fr-FR")}`
          : gap && `Non classé : ${BALANCE_GAP[gap].toLowerCase()}`}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-4">
        <Link href={`/territoires/${territory.id}`} className={textLink}>
          Voir le territoire
        </Link>
        <Link
          href={housingMapUrl({ territoire: territory.id })}
          className={textLink}
        >
          Voir ses bâtiments
        </Link>
      </p>
      <Button
        variant="ghost"
        size="icon"
        className="absolute top-1 right-1"
        aria-label="Fermer le détail du territoire"
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

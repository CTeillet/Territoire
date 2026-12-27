"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { HousingGroupSummary } from "@/components/housing/housing-group-list";
import { CategorySwatch } from "@/components/housing/map/housing-map-legend";
import { Notice } from "@/components/shared/notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fetchHousingGroup } from "@/lib/housing-api";
import { heightLabel } from "@/lib/housing-map";
import { HOUSING_RELIABILITY, HousingGroupDetail } from "@/models/housing";
import {
  HOUSING_MAP_CATEGORIES,
  HousingMapSelection,
  HousingMapTerritory,
} from "@/models/housing-map";

/** Bâtiment choisi sur la carte. À monter avec l'identifiant du bâtiment pour clé. */
export function HousingMapPanel({
  selection,
  territories,
  territoryId,
  onTerritory,
  onClose,
}: {
  selection: HousingMapSelection;
  /** Territoires de la carte. */
  territories: HousingMapTerritory[];
  /** Territoire mis en évidence. */
  territoryId: string | null;
  onTerritory: (territoryId: string | null) => void;
  onClose: () => void;
}) {
  const { id, category, reliability } = selection;
  const [detail, setDetail] = useState<HousingGroupDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchHousingGroup(id)
      .then((result) => {
        if (!cancelled) setDetail(result);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const own = territories.filter(({ id }) =>
    detail?.group.territories.some(
      (item) => item.id === id && item.distanceMeters === 0
    )
  );
  const constructions = detail?.breakdown.constructions ?? [];
  return (
    <section aria-label="Bâtiment choisi" className="space-y-2 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 font-medium">
          <CategorySwatch category={category} />
          {HOUSING_MAP_CATEGORIES[category].label}
          {reliability && (
            <Badge variant={HOUSING_RELIABILITY[reliability].tone}>
              {HOUSING_RELIABILITY[reliability].label}
            </Badge>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="-mt-2 -mr-2 shrink-0"
          aria-label="Fermer"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      {error ? (
        <Notice tone="warning">{error}</Notice>
      ) : detail ? (
        <div className="flex flex-col gap-1">
          <HousingGroupSummary group={detail.group} />
          {constructions.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {constructions.length > 1 &&
                `Groupe de ${constructions.length} constructions · `}
              {heightLabel(constructions)}
            </p>
          )}
          {own.length > 0 && (
            <div
              role="group"
              aria-label="Territoire à mettre en évidence"
              className="flex flex-wrap items-center gap-2 pt-2"
            >
              <span className="text-xs text-muted-foreground">
                Mettre en évidence
              </span>
              {own.map(({ id, name }) => (
                <Button
                  key={id}
                  variant={id === territoryId ? "default" : "outline"}
                  size="sm"
                  aria-pressed={id === territoryId}
                  onClick={() => onTerritory(id === territoryId ? null : id)}
                >
                  {name}
                </Button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p role="status" className="text-muted-foreground">
          Chargement du bâtiment...
        </p>
      )}
    </section>
  );
}

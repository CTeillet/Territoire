"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HousingCount } from "@/components/housing/housing-count";
import { HousingGroupList } from "@/components/housing/housing-group-list";
import { HousingSource } from "@/components/housing/housing-source";
import {
  fetchHousingBuildings,
  fetchTerritoryHousing,
} from "@/lib/housing-api";
import { housingMapUrl } from "@/lib/housing-map-state";
import {
  HOUSING_RELIABILITY,
  HousingGroup,
  housingLabel,
  HousingOverview,
  TerritoryHousing,
} from "@/models/housing";
import { canManageSettings } from "@/models/role";
import { useAppSelector } from "@/store/store";

const buildings = (count: number) =>
  `${count} ${count > 1 ? "bâtiments" : "bâtiment"}`;

/** Ce qui empêche le nombre d'être complet, en clair. */
function remarks(housing: TerritoryHousing): string[] {
  if (housing.status === "EXCLUDED")
    return [
      "Zone d'activités : ce territoire est hors de l'estimation des logements.",
    ];
  const lines: string[] = [];
  if (housing.sharedBuildings > 0)
    lines.push(
      `${buildings(housing.sharedBuildings)} à cheval sur plusieurs territoires : ${housingLabel(housing.sharedHousing)} à répartir, non comptés ici.`
    );
  if (housing.overflowBuildings > 0)
    lines.push(
      `${buildings(housing.overflowBuildings)} en partie hors du territoire (${housing.overflowHousing} logements), à vérifier : non compté.`
    );
  if (housing.correctedHousing > 0)
    lines.push(
      `Dont ${housingLabel(housing.correctedHousing)} d'après une correction manuelle.`
    );
  if (housing.unknownToCheck > 0)
    lines.push(
      `${buildings(housing.unknownToCheck)} sans nombre de logements connu, d'au moins 50 m² : peut-être habité.`
    );
  if (housing.status === "UNKNOWN")
    lines.push("Aucun nombre de logements connu pour ce territoire.");
  return lines;
}

/**
 * Logements d'un territoire (fiche). Absent tant qu'aucune donnée n'est chargée ou si l'estimation est désactivée.
 * Le détail par bâtiment est réservé à ADMIN et SUPERVISEUR.
 */
export function HousingCard({
  territoryId,
  shape,
}: {
  territoryId: string;
  /** Forme du territoire (GeoJSON) : un pâté ajouté ou retiré relance le calcul. */
  shape: string;
}) {
  const role = useAppSelector((state) => state.auth.user?.role);
  const [overview, setOverview] = useState<HousingOverview | null>(null);
  const [groups, setGroups] = useState<HousingGroup[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchTerritoryHousing(territoryId)
      .then((result) => {
        if (cancelled) return;
        setOverview(result);
        setGroups(null);
      })
      .catch((e: Error) => {
        if (!cancelled) toast.error(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [territoryId, shape]);

  const housing = overview?.territories.find(
    (item) => item.territoryId === territoryId
  );
  if (!overview?.source || !housing) return null;

  const toggleBuildings = async () => {
    if (groups) {
      setGroups(null);
      return;
    }
    setLoading(true);
    try {
      setGroups(await fetchHousingBuildings(territoryId));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const reliability =
    housing.reliability && HOUSING_RELIABILITY[housing.reliability];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Logements (estimation)</CardTitle>
        {canManageSettings(role) && (
          <CardAction className="flex flex-wrap justify-end gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={housingMapUrl({ territoire: territoryId })}>
                Voir sur la carte
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-expanded={groups !== null}
              disabled={loading}
              onClick={toggleBuildings}
            >
              {groups ? "Masquer les bâtiments" : "Voir les bâtiments"}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <HousingCount housing={housing} className="text-2xl font-bold" />
          {reliability && (
            <Badge variant={reliability.tone}>{reliability.label}</Badge>
          )}
        </div>
        {remarks(housing).map((line) => (
          <p key={line} className="text-sm">
            {line}
          </p>
        ))}
        <HousingSource overview={overview} />
        {groups && (
          <HousingGroupList
            groups={groups}
            emptyMessage="Aucun bâtiment dans ce territoire."
          />
        )}
      </CardContent>
    </Card>
  );
}

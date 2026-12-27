"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { HousingAddresses } from "@/components/housing/housing-addresses";
import {
  groupStates,
  HousingStateBadge,
} from "@/components/housing/housing-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { textLink } from "@/components/shared/tones";
import { housingBuildingUrl } from "@/lib/housing-review";
import { cn } from "@/lib/utils";
import { correctionText, HousingGroup, positionText } from "@/models/housing";

const PAGE_SIZE = 50;
const plural = (count: number, singular: string, many = `${singular}s`) =>
  `${count.toLocaleString("fr-FR")} ${count > 1 ? many : singular}`;

const countLabel = ({ housingCount, landRecord }: HousingGroup) =>
  housingCount !== null
    ? plural(housingCount, "logement")
    : landRecord
      ? "Nombre non renseigné"
      : "Nombre inconnu";

/** Un bâtiment hors de tout territoire peut en toucher un sans y avoir de surface : « à 0 m ». */
const position = (
  { placement }: HousingGroup,
  territory: HousingGroup["territories"][number]
) =>
  placement === "NEARBY"
    ? `à ${territory.distanceMeters} m`
    : positionText(territory);

/** Ce qu'il faut savoir d'un bâtiment, avec le lien vers sa fiche. */
export function HousingGroupSummary({ group }: { group: HousingGroup }) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          {group.addresses.length > 0 ? (
            <HousingAddresses addresses={group.addresses} />
          ) : (
            <p className="text-muted-foreground">Sans adresse</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {groupStates(group).map((state) => (
            <HousingStateBadge key={state} state={state} />
          ))}
          <Badge variant={group.housingCount === null ? "neutral" : "info"}>
            {countLabel(group)}
          </Badge>
        </div>
      </div>
      {group.territories.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {group.territories.map((territory) => (
            <li key={territory.id}>
              <Link href={`/territoires/${territory.id}`} className={textLink}>
                {territory.name}
              </Link>{" "}
              <span className="text-muted-foreground">
                ({territory.city}) · {position(group, territory)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {group.correction && <p>{correctionText(group.correction)}</p>}
      <p>
        <Link
          href={housingBuildingUrl(group.id)}
          className={textLink}
          aria-label={`Voir le bâtiment ${group.addresses[0] ?? group.id}`}
        >
          Voir le bâtiment
        </Link>
      </p>
      <p className="text-xs break-all text-muted-foreground">
        {[
          group.usage,
          `${group.area.toLocaleString("fr-FR")} m² au sol`,
          group.fictiveGeometry && "emplacement approximatif",
          group.id,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </>
  );
}

function HousingGroupItem({
  group,
  resumed,
}: {
  group: HousingGroup;
  resumed: boolean;
}) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (resumed) ref.current?.scrollIntoView?.({ block: "center" });
  }, [resumed]);
  return (
    <li
      ref={ref}
      aria-current={resumed || undefined}
      className={cn(
        "flex flex-col gap-1 py-3 text-sm",
        resumed && "-mx-2 rounded-md bg-muted px-2"
      )}
    >
      <HousingGroupSummary group={group} />
    </li>
  );
}

/**
 * Bâtiments avec leurs adresses, leur nombre de logements et leurs territoires, 50 à la fois. `resumeId` : bâtiment à
 * ramener à l'écran, au retour de sa fiche.
 */
export function HousingGroupList({
  groups,
  emptyMessage,
  resumeId = null,
}: {
  groups: HousingGroup[];
  emptyMessage: string;
  resumeId?: string | null;
}) {
  const [shown, setShown] = useState(() => {
    const index = groups.findIndex(({ id }) => id === resumeId);
    return PAGE_SIZE * Math.max(1, Math.ceil((index + 1) / PAGE_SIZE));
  });
  if (groups.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;
  }
  return (
    <>
      <ul className="divide-y">
        {groups.slice(0, shown).map((group) => (
          <HousingGroupItem
            key={group.id}
            group={group}
            resumed={group.id === resumeId}
          />
        ))}
      </ul>
      {groups.length > shown && (
        <Button
          variant="outline"
          className="mt-3"
          onClick={() => setShown((count) => count + PAGE_SIZE)}
        >
          Voir plus ({groups.length - shown})
        </Button>
      )}
    </>
  );
}

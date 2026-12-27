"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { textLink } from "@/components/shared/tones";
import { HousingGroup } from "@/models/housing";

const PAGE_SIZE = 50;
const MAX_ADDRESSES = 3;

const plural = (count: number, singular: string, many = `${singular}s`) =>
  `${count.toLocaleString("fr-FR")} ${count > 1 ? many : singular}`;

const countLabel = ({ housingCount, landRecord }: HousingGroup) =>
  housingCount !== null
    ? plural(housingCount, "logement")
    : landRecord
      ? "Nombre non renseigné"
      : "Nombre inconnu";

/** Où est le bâtiment par rapport à un territoire : part à l'intérieur, ou distance. */
const position = (
  { placement }: HousingGroup,
  territory: HousingGroup["territories"][number]
) =>
  placement === "NEARBY"
    ? `à ${territory.distanceMeters} m`
    : territory.coveragePercent === 0
      ? "moins de 1 %"
      : `${territory.coveragePercent} %`;

function HousingGroupItem({ group }: { group: HousingGroup }) {
  const [allAddresses, setAllAddresses] = useState(false);
  const hidden = group.addresses.length - MAX_ADDRESSES;
  const addresses =
    allAddresses || hidden <= 0
      ? group.addresses
      : group.addresses.slice(0, MAX_ADDRESSES);
  return (
    <li className="flex flex-col gap-1 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          {addresses.length > 0 ? (
            addresses.map((address, index) => <p key={index}>{address}</p>)
          ) : (
            <p className="text-muted-foreground">Sans adresse</p>
          )}
          {hidden > 0 && (
            <button
              type="button"
              className={textLink}
              aria-expanded={allAddresses}
              onClick={() => setAllAddresses((all) => !all)}
            >
              {allAddresses
                ? "Moins d'adresses"
                : `et ${plural(hidden, "autre adresse", "autres adresses")}`}
            </button>
          )}
        </div>
        <Badge variant={group.housingCount === null ? "neutral" : "info"}>
          {countLabel(group)}
        </Badge>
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
    </li>
  );
}

/** Bâtiments avec leurs adresses, leur nombre de logements et leurs territoires, 50 à la fois. */
export function HousingGroupList({
  groups,
  emptyMessage,
}: {
  groups: HousingGroup[];
  emptyMessage: string;
}) {
  const [shown, setShown] = useState(PAGE_SIZE);
  if (groups.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;
  }
  return (
    <>
      <ul className="divide-y">
        {groups.slice(0, shown).map((group) => (
          <HousingGroupItem key={group.id} group={group} />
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

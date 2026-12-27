"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import {
  countText,
  listedItem,
  TerritoryListContent,
} from "@/components/housing/balance/balance-lists";
import { PagedHousing } from "@/components/housing/far-housing";
import { SearchInput } from "@/components/shared/search-input";
import { textLink } from "@/components/shared/tones";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchBalanceBuildings } from "@/lib/housing-api";
import { BALANCE_GAP, RankedTerritory } from "@/lib/housing-balance";
import { housingMapUrl } from "@/lib/housing-map-state";
import { filterBySearch } from "@/lib/search";
import { cn } from "@/lib/utils";
import { HousingFarPage } from "@/models/housing";
import {
  BALANCE_CATEGORY,
  HOUSING_BALANCE_ITEM,
  HousingBalanceItem,
} from "@/models/housing-balance";

const PAGE_SIZE = 50;

/** Pastille d'une catégorie ; son nom est toujours écrit à côté. */
export const CategoryMark = ({ className }: { className: string }) => (
  <span
    aria-hidden="true"
    className={cn("inline-block size-3 shrink-0 rounded-sm border", className)}
  />
);

function TerritoryItem({ item }: { item: RankedTerritory }) {
  const { territory, category, gap, percent } = item;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm">
      <div>
        <Link href={`/territoires/${territory.id}`} className={textLink}>
          {territory.name}
        </Link>{" "}
        <span className="text-muted-foreground">({territory.city})</span>
        <p className="flex items-center gap-1.5 text-muted-foreground">
          {category && (
            <CategoryMark className={BALANCE_CATEGORY[category].mark} />
          )}
          {category
            ? `${BALANCE_CATEGORY[category].label}, ${Math.round(percent!)} % de la référence`
            : gap && BALANCE_GAP[gap]}
        </p>
      </div>
      <div className="text-right">
        <p className="font-medium tabular-nums">{countText(item)}</p>
        <Link
          href={housingMapUrl({ territoire: territory.id })}
          className={textLink}
          aria-label={`Voir ${territory.name} sur la carte`}
        >
          Voir sur la carte
        </Link>
      </div>
    </li>
  );
}

function TerritoryItems({ items }: { items: RankedTerritory[] }) {
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  const found = filterBySearch(items, search, ({ territory }) => [
    territory.name,
    territory.city,
  ]);
  return (
    <div className="space-y-3">
      {items.length > 10 && (
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Rechercher un territoire..."
          label="Rechercher un territoire"
        />
      )}
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {found.length} {found.length > 1 ? "territoires" : "territoire"}
      </p>
      <ul className="divide-y">
        {found.slice(0, shown).map((item) => (
          <TerritoryItem key={item.territory.id} item={item} />
        ))}
      </ul>
      {found.length > shown && (
        <Button
          variant="outline"
          onClick={() => setShown((count) => count + PAGE_SIZE)}
        >
          Voir plus ({found.length - shown})
        </Button>
      )}
    </div>
  );
}

function BuildingItems({
  item,
  city,
  search,
  page,
  resumeId,
  onSearch,
  onPage,
}: Pick<Props, "city" | "search" | "page" | "resumeId" | "onSearch"> & {
  item: HousingBalanceItem;
  onPage: (page: HousingFarPage) => void;
}) {
  const load = useCallback(
    (text: string, index: number) =>
      fetchBalanceBuildings(item, city, text, index),
    [item, city]
  );
  return (
    <div className="space-y-3">
      <SearchInput
        value={search}
        onChange={onSearch}
        placeholder="Rechercher une adresse..."
        label="Rechercher une adresse"
      />
      <PagedHousing
        search={search.trim()}
        load={load}
        label="bâtiments"
        emptyMessage="Aucun bâtiment."
        initialPage={page}
        resumeId={resumeId}
        onPage={onPage}
      />
    </div>
  );
}

interface Props {
  /** Nom de la liste (cf. balanceList), null si fermée. */
  list: string | null;
  /** Territoires de la liste ; null pour une liste de bâtiments. */
  territories: TerritoryListContent | null;
  /** Commune affichée, vide pour toutes. */
  city: string;
  search: string;
  page: number;
  /** Bâtiment d'où l'on revient. */
  resumeId: string | null;
  onSearch: (search: string) => void;
  /** Page de bâtiments affichée. Doit rester la même fonction d'un rendu à l'autre. */
  onPage: (page: HousingFarPage) => void;
  onClose: () => void;
}

/** Ce qu'il y a derrière un chiffre du bilan : des bâtiments ou des territoires. */
export function BalanceListDialog({
  list,
  territories,
  city,
  onClose,
  ...buildings
}: Props) {
  const listed = list && listedItem(list);
  const item = listed && listed in HOUSING_BALANCE_ITEM ? listed : null;
  const title = item ? HOUSING_BALANCE_ITEM[item].label : territories?.title;
  if (!title) return null;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="md:max-h-[90svh] md:max-w-2xl md:overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {title}
            {item && city && `, ${city}`}
          </DialogTitle>
          <DialogDescription>
            {item ? HOUSING_BALANCE_ITEM[item].help : territories?.help}
          </DialogDescription>
        </DialogHeader>
        {item ? (
          <BuildingItems item={item} city={city} {...buildings} />
        ) : (
          <TerritoryItems key={list} items={territories!.items} />
        )}
      </DialogContent>
    </Dialog>
  );
}

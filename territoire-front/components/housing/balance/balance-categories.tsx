"use client";

import { CategoryMark } from "@/components/housing/balance/balance-list-dialog";
import { balanceList } from "@/components/housing/balance/balance-lists";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { BalanceThresholds, RankedTerritory } from "@/lib/housing-balance";
import { BALANCE_CATEGORY, BalanceCategory } from "@/models/housing-balance";

const rangeOf = (
  category: BalanceCategory,
  limits: BalanceThresholds
): string => {
  const { verySmallPercent, smallPercent, largePercent, veryLargePercent } =
    limits;
  return {
    VERY_SMALL: `moins de ${verySmallPercent} %`,
    SMALL: `${verySmallPercent} à ${smallPercent} %`,
    BALANCED: `${smallPercent} à ${largePercent} %`,
    LARGE: `${largePercent} à ${veryLargePercent} %`,
    VERY_LARGE: `plus de ${veryLargePercent} %`,
    TO_CONFIRM: `sous ${smallPercent} %, données manquantes`,
  }[category];
};

/** Territoires de chaque catégorie, en part de leur référence. */
export function BalanceCategories({
  ranked,
  limits,
  onOpen,
}: {
  ranked: RankedTerritory[];
  limits: BalanceThresholds;
  onOpen: (list: string) => void;
}) {
  const count = (category: BalanceCategory | null) =>
    ranked.filter((item) => item.category === category).length;
  const unclassified = count(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Équilibre des territoires</CardTitle>
        <CardDescription>
          Taille de chaque territoire par rapport à sa référence. Une aide à la
          décision : aucun territoire n&apos;est modifié.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
          {(Object.keys(BALANCE_CATEGORY) as BalanceCategory[]).map(
            (category) => (
              <li key={category}>
                <button
                  type="button"
                  className="flex h-full w-full cursor-pointer flex-col items-start rounded-lg border p-3 text-left hover:bg-muted/50"
                  onClick={() => onOpen(balanceList.category(category))}
                >
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    <CategoryMark className={BALANCE_CATEGORY[category].mark} />
                    {BALANCE_CATEGORY[category].label}
                  </span>
                  <span className="text-2xl font-bold tabular-nums">
                    {count(category)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {rangeOf(category, limits)}
                  </span>
                </button>
              </li>
            )
          )}
        </ul>
        {unclassified > 0 && (
          <Button
            variant="outline"
            onClick={() => onOpen(balanceList.category("NONE"))}
          >
            Voir les territoires non classés ({unclassified})
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

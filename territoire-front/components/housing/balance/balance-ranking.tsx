"use client";

import { useState } from "react";
import Link from "next/link";
import {
  balanceList,
  countText,
} from "@/components/housing/balance/balance-lists";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { countOf, isMinimum, RankedTerritory } from "@/lib/housing-balance";
import { cn } from "@/lib/utils";
import { BALANCE_CATEGORY } from "@/models/housing-balance";

const SHOWN = 10;

/** Territoires retenus qui ont le plus ou le moins de logements. */
export function BalanceRanking({
  ranked,
  onOpen,
}: {
  ranked: RankedTerritory[];
  onOpen: (list: string) => void;
}) {
  const [order, setOrder] = useState<"largest" | "smallest">("largest");
  const smallest = order === "smallest";
  const shown = ranked
    // Un nombre qui n'est qu'un minimum ne dit pas que le territoire est petit
    .filter(
      ({ included, territory }) =>
        included && !(smallest && isMinimum(territory))
    )
    .toSorted(
      (a, b) =>
        (smallest ? 1 : -1) * (countOf(a.territory) - countOf(b.territory)) ||
        a.territory.name.localeCompare(b.territory.name)
    )
    .slice(0, SHOWN);
  const highest = Math.max(1, ...shown.map((item) => countOf(item.territory)));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Classement</CardTitle>
        <CardDescription>
          {smallest
            ? "Territoires complets seulement."
            : "« ≥ » : le nombre est un minimum."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Tabs
          value={order}
          onValueChange={(value) => setOrder(value as typeof order)}
        >
          <TabsList aria-label="Ordre du classement">
            <TabsTrigger value="largest">Plus grands</TabsTrigger>
            <TabsTrigger value="smallest">Plus petits</TabsTrigger>
          </TabsList>
        </Tabs>
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucun territoire complet.
          </p>
        ) : (
          <ol>
            {shown.map((item) => (
              <li key={item.territory.id}>
                <Link
                  href={`/territoires/${item.territory.id}`}
                  className="grid grid-cols-[7.5rem_minmax(0,1fr)_3.5rem] items-center gap-2 rounded-md py-1 text-sm hover:bg-muted"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {item.territory.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {item.territory.city}
                    </span>
                  </span>
                  <span className="h-4 rounded-r bg-muted">
                    <span
                      title={
                        item.category
                          ? BALANCE_CATEGORY[item.category].label
                          : undefined
                      }
                      className={cn(
                        "block h-full rounded-r",
                        item.category
                          ? BALANCE_CATEGORY[item.category].mark
                          : "bg-muted-foreground/40"
                      )}
                      style={{
                        width: `${(100 * countOf(item.territory)) / highest}%`,
                      }}
                    />
                  </span>
                  <span className="text-right font-medium tabular-nums">
                    {countText(item)}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
        <Button
          variant="outline"
          onClick={() => onOpen(balanceList.landmark("all"))}
        >
          Voir tous les territoires
        </Button>
      </CardContent>
    </Card>
  );
}

"use client";

import { balanceList } from "@/components/housing/balance/balance-lists";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { balanceStats, MIN_REFERENCE } from "@/lib/housing-balance";
import { cn } from "@/lib/utils";
import { TerritoryBalance } from "@/models/housing-balance";
import { TerritoryType, TYPE_TRANSLATIONS } from "@/models/territory-type";

const TICKS = 4;
const STEPS = [5, 10, 20, 25, 40, 50, 60, 75, 100, 150, 200, 500, 1000];

/** Dispersion des territoires retenus, commune par commune puis type par type. */
export function BalanceComparison({
  territories,
  onOpen,
}: {
  /** Seulement ceux qui entrent dans les statistiques. */
  territories: TerritoryBalance[];
  onOpen: (list: string) => void;
}) {
  const rows = [...new Set(territories.map(({ city }) => city))]
    .toSorted((a, b) => a.localeCompare(b))
    .flatMap((city) => {
      const inCity = territories.filter((item) => item.city === city);
      return [
        { city, type: null, members: inCity },
        ...Object.values(TerritoryType)
          .map((type) => ({
            city,
            type,
            members: inCity.filter((item) => item.type === type),
          }))
          .filter(({ members }) => members.length > 0),
      ];
    })
    .map((row) => ({
      ...row,
      stats:
        row.members.length >= MIN_REFERENCE ? balanceStats(row.members) : null,
    }));
  const highest = Math.max(1, ...rows.map(({ stats }) => stats?.high ?? 0));
  const step =
    STEPS.find((value) => value * TICKS >= highest) ??
    Math.ceil(highest / TICKS);
  const at = (value: number) => `${(100 * value) / (step * TICKS)}%`;
  const text = (value: number) => Math.round(value);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Communes et types</CardTitle>
        <CardDescription>
          Trait fin : du premier au neuvième décile. Barre : la moitié centrale.
          Repère : la médiane.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul>
          {rows.map(({ city, type, members, stats }) => {
            const name = type ? TYPE_TRANSLATIONS[type] : city;
            return (
              <li key={`${city}-${type}`}>
                <button
                  type="button"
                  aria-label={
                    `${type ? `${city}, ${name}` : city} : ${members.length} ${members.length > 1 ? "territoires" : "territoire"}, ` +
                    (stats
                      ? `médiane ${text(stats.median)}, moitié centrale de ${text(stats.firstQuartile)} à ${text(stats.thirdQuartile)}`
                      : "trop peu pour comparer")
                  }
                  className="grid w-full cursor-pointer grid-cols-[8.5rem_minmax(0,1fr)_2rem] sm:grid-cols-[13rem_minmax(0,1fr)_2.5rem] items-center gap-2 rounded-md py-1.5 text-left text-sm hover:bg-muted"
                  onClick={() => onOpen(balanceList.group(city, type))}
                >
                  <span
                    className={cn(
                      "flex min-w-0 gap-1",
                      type ? "pl-3 text-muted-foreground" : "font-medium"
                    )}
                  >
                    <span className="truncate">{name}</span>
                    <span>({members.length})</span>
                  </span>
                  {stats ? (
                    <>
                      <span className="relative h-5">
                        <span
                          className="absolute top-1/2 h-px bg-muted-foreground"
                          style={{
                            left: at(stats.low),
                            width: at(stats.high - stats.low),
                          }}
                        />
                        <span
                          className={cn(
                            "absolute inset-y-1 rounded-sm",
                            type
                              ? "bg-[#a9cbf5] dark:bg-[#2f5788]"
                              : "bg-[#257de0] dark:bg-[#338ced]"
                          )}
                          style={{
                            left: at(stats.firstQuartile),
                            width: at(
                              stats.thirdQuartile - stats.firstQuartile
                            ),
                          }}
                        />
                        <span
                          className="absolute inset-y-0 w-0.5 bg-foreground"
                          style={{ left: at(stats.median) }}
                        />
                      </span>
                      <span className="text-right font-medium tabular-nums">
                        {text(stats.median)}
                      </span>
                    </>
                  ) : (
                    <span className="col-span-2 text-muted-foreground">
                      Trop peu de territoires
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <div
          aria-hidden="true"
          className="grid grid-cols-[8.5rem_minmax(0,1fr)_2rem] sm:grid-cols-[13rem_minmax(0,1fr)_2.5rem] gap-2 border-t pt-1 text-xs text-muted-foreground tabular-nums"
        >
          <span>Logements</span>
          <span className="flex justify-between">
            {Array.from({ length: TICKS + 1 }, (_, index) => (
              <span key={index}>{index * step}</span>
            ))}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

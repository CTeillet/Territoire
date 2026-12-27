"use client";

import {
  balanceList,
  binLabel,
  Landmark,
} from "@/components/housing/balance/balance-lists";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { BalanceStats, HistogramBin } from "@/lib/housing-balance";

const round = (value: number) => Math.round(value).toLocaleString("fr-FR");

/** Combien de territoires par nombre de logements, et les chiffres qui résument leur dispersion. */
export function BalanceDistribution({
  bins,
  stats,
  onOpen,
}: {
  bins: HistogramBin[];
  stats: BalanceStats;
  onOpen: (list: string) => void;
}) {
  const highest = Math.max(
    ...bins.map(({ territories }) => territories.length)
  );
  const width = bins[0].to ?? 1;
  // Place de la médiane sur l'axe, au plus à la fin de la dernière tranche
  const median = Math.min(100, (100 * stats.median) / (width * bins.length));
  const figures: { label: string; value: string; landmark: Landmark }[] = [
    { label: "Moyenne", value: round(stats.mean), landmark: "all" },
    { label: "Médiane", value: round(stats.median), landmark: "all" },
    { label: "Minimum", value: round(stats.min), landmark: "min" },
    { label: "Maximum", value: round(stats.max), landmark: "max" },
    {
      label: "1er quartile",
      value: round(stats.firstQuartile),
      landmark: "q1",
    },
    {
      label: "3e quartile",
      value: round(stats.thirdQuartile),
      landmark: "q3",
    },
    { label: "Écart type", value: round(stats.deviation), landmark: "all" },
    {
      label: "Dispersion",
      value: stats.dispersion === null ? "—" : `${round(stats.dispersion)} %`,
      landmark: "all",
    },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Distribution</CardTitle>
        <CardDescription>
          Territoires par nombre de logements
          {bins.length > 1 && `, par tranche de ${width}`}. Trait : médiane.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="relative">
            <ul className="flex h-48 items-end gap-0.5 border-b">
              {bins.map((bin) => {
                const count = bin.territories.length;
                return (
                  <li key={bin.from} className="h-full min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={count === 0}
                      title={`${binLabel(bin)} : ${count}`}
                      aria-label={`${binLabel(bin)} : ${count} ${count > 1 ? "territoires" : "territoire"}`}
                      className="group flex h-full w-full cursor-pointer flex-col justify-end text-center text-xs text-muted-foreground tabular-nums disabled:cursor-default"
                      onClick={() => onOpen(balanceList.bin(bin.from))}
                    >
                      {count > 0 && count}
                      <span
                        className="block rounded-t bg-[#257de0] group-hover:bg-[#1d5fb8] dark:bg-[#338ced] dark:group-hover:bg-[#6fb0f5]"
                        style={{ height: `${(88 * count) / highest}%` }}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
            {bins.length > 1 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 border-l-2 border-dashed border-foreground/70"
                style={{ left: `${median}%` }}
              />
            )}
          </div>
          <div
            aria-hidden="true"
            className="flex gap-0.5 pt-1 text-xs text-muted-foreground tabular-nums"
          >
            {bins.map(({ from, to }) => (
              <span key={from} className="min-w-0 flex-1">
                {from}
                {to === null && "+"}
              </span>
            ))}
          </div>
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {figures.map(({ label, value, landmark }) => (
            <li key={label}>
              <button
                type="button"
                className="w-full cursor-pointer rounded-md bg-muted px-3 py-2 text-left hover:bg-muted/60"
                onClick={() => onOpen(balanceList.landmark(landmark))}
              >
                <span className="block text-xs text-muted-foreground">
                  {label}
                </span>
                <span className="text-lg font-semibold tabular-nums">
                  {value}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Dispersion : écart type en part de la moyenne. Plus elle est basse,
          plus les territoires se ressemblent.
        </p>
      </CardContent>
    </Card>
  );
}

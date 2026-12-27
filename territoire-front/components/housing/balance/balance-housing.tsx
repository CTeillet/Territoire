"use client";

import { balanceList } from "@/components/housing/balance/balance-lists";
import { StatCard } from "@/components/shared/ui/stat-card";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { sumCommunes } from "@/lib/housing-balance";
import { cn } from "@/lib/utils";
import {
  CommuneBalance,
  HOUSING_BALANCE_ITEM,
  HousingBalanceItem,
} from "@/models/housing-balance";

/** Postes qui se partagent les logements, dans l'ordre de la barre. */
const SHARES: { item: HousingBalanceItem; mark: string }[] = [
  { item: "ASSIGNED", mark: "bg-[#257de0] dark:bg-[#338ced]" },
  { item: "TO_DISTRIBUTE", mark: "bg-[#f47230] dark:bg-[#e76624]" },
  { item: "OVERFLOW", mark: "bg-[#f2a600] dark:bg-[#d28e05]" },
  { item: "BUSINESS", mark: "bg-[#6a4ce2] dark:bg-[#9887ef]" },
  { item: "EXCLUDED", mark: "bg-[#ee7fac] dark:bg-[#e24d8b]" },
  { item: "OUTSIDE", mark: "bg-[#a3a3a3] dark:bg-[#737373]" },
];

const number = (value: number) => value.toLocaleString("fr-FR");
const plural = (count: number, one: string, many: string) =>
  `${number(count)} ${count > 1 ? many : one}`;

/** Où sont les logements des communes affichées ; chaque chiffre ouvre ses bâtiments. */
export function BalanceHousing({
  communes,
  onOpen,
}: {
  communes: CommuneBalance[];
  onOpen: (list: string) => void;
}) {
  const { tally, sourceHousing, unknownInside, coverage } =
    sumCommunes(communes);
  const all = tally("ALL").housing;
  const share = (item: HousingBalanceItem) =>
    all > 0
      ? `${Math.round((100 * tally(item).housing) / all)} % de la référence`
      : undefined;
  const correction = all - sourceHousing;
  const open = (item: HousingBalanceItem) => () =>
    onOpen(balanceList.item(item));
  const label = (item: HousingBalanceItem) => HOUSING_BALANCE_ITEM[item].label;

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          title={label("ALL")}
          value={number(all)}
          hint={
            correction === 0
              ? "dans les communes chargées"
              : `dont ${correction > 0 ? "+" : "−"}${number(Math.abs(correction))} par correction`
          }
          onClick={open("ALL")}
        />
        <StatCard
          title={label("ASSIGNED")}
          value={number(tally("ASSIGNED").housing)}
          hint={share("ASSIGNED")}
          onClick={open("ASSIGNED")}
        />
        <StatCard
          title={label("TO_DISTRIBUTE")}
          value={number(tally("TO_DISTRIBUTE").housing)}
          hint={plural(
            tally("TO_DISTRIBUTE").buildings,
            "résidence partagée",
            "résidences partagées"
          )}
          onClick={open("TO_DISTRIBUTE")}
        />
        <StatCard
          title={label("OVERFLOW")}
          value={number(tally("OVERFLOW").housing)}
          hint={plural(tally("OVERFLOW").buildings, "bâtiment", "bâtiments")}
          onClick={open("OVERFLOW")}
        />
        <StatCard
          title={label("OUTSIDE")}
          value={number(tally("OUTSIDE").housing)}
          hint={share("OUTSIDE")}
          onClick={open("OUTSIDE")}
        />
        <StatCard
          title={label("CORRECTED")}
          value={number(tally("CORRECTED").housing)}
          hint={plural(tally("CORRECTED").buildings, "bâtiment", "bâtiments")}
          onClick={open("CORRECTED")}
        />
        <StatCard
          title={label("UNKNOWN")}
          value={number(tally("UNKNOWN").buildings)}
          hint={`dont ${number(unknownInside)} dans les territoires`}
          onClick={open("UNKNOWN")}
        />
        <StatCard
          title="Couverture des territoires"
          value={
            coverage === null
              ? "Inconnue"
              : `${coverage.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`
          }
          hint="des logements qui les touchent"
          onClick={() => onOpen(balanceList.coverage)}
        />
      </div>

      {all > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Où sont les logements de référence ?</CardTitle>
            <CardDescription>
              Chaque bâtiment est compté une seule fois, même s&apos;il touche
              plusieurs territoires.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* La légende porte les boutons et les chiffres : la barre ne fait que les montrer */}
            <div aria-hidden="true" className="flex h-6 gap-0.5">
              {SHARES.filter(({ item }) => tally(item).housing > 0).map(
                ({ item, mark }) => (
                  <span
                    key={item}
                    title={`${label(item)} : ${number(tally(item).housing)}`}
                    className={cn(
                      "min-w-1 cursor-pointer first:rounded-l last:rounded-r",
                      mark
                    )}
                    style={{ flex: `${tally(item).housing} 0 0` }}
                    onClick={open(item)}
                  />
                )
              )}
            </div>
            <ul className="flex flex-wrap gap-x-2 gap-y-1 text-sm">
              {SHARES.filter(
                ({ item }) => item !== "EXCLUDED" || tally(item).housing > 0
              ).map(({ item, mark }) => (
                <li key={item}>
                  <button
                    type="button"
                    className="flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 hover:bg-muted"
                    onClick={open(item)}
                  >
                    <span
                      aria-hidden="true"
                      className={cn("size-3 rounded-sm", mark)}
                    />
                    {label(item)}{" "}
                    <span className="font-medium tabular-nums">
                      {number(tally(item).housing)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}

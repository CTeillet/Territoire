"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, FileDown } from "lucide-react";
import { toast } from "sonner";
import { BalanceCategories } from "@/components/housing/balance/balance-categories";
import { BalanceComparison } from "@/components/housing/balance/balance-comparison";
import { BalanceDistribution } from "@/components/housing/balance/balance-distribution";
import { balanceExport } from "@/components/housing/balance/balance-export";
import { BalanceHousing } from "@/components/housing/balance/balance-housing";
import { BalanceListDialog } from "@/components/housing/balance/balance-list-dialog";
import { territoryList } from "@/components/housing/balance/balance-lists";
import { BalanceMap } from "@/components/housing/balance/balance-map";
import { BalanceRanking } from "@/components/housing/balance/balance-ranking";
import { BalanceSimulation } from "@/components/housing/balance/balance-simulation";
import { BalanceTarget } from "@/components/housing/balance/balance-target";
import { Notice } from "@/components/shared/notice";
import { EmptyState, LoadingState } from "@/components/shared/page-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { downloadFile, safeFileName } from "@/lib/file-share";
import { exportHousingBalance, fetchHousingBalance } from "@/lib/housing-api";
import {
  BalanceState,
  balanceStats,
  histogram,
  isMinimum,
  parseTarget,
  rankTerritories,
  readBalance,
  saveBalance,
} from "@/lib/housing-balance";
import { HousingFarPage } from "@/models/housing";
import {
  BALANCE_REFERENCE,
  BalanceMode,
  BalanceReference,
  HousingBalance as Balance,
} from "@/models/housing-balance";
import { TerritoryType, TYPE_TRANSLATIONS } from "@/models/territory-type";

/**
 * Bilan des logements : où ils sont, et si les territoires sont de taille comparable. `onBuildings` reçoit les
 * bâtiments affichés, pour passer de l'un à l'autre depuis leur fiche.
 */
export function HousingBalance({
  resumeId,
  onBuildings,
}: {
  resumeId: string | null;
  onBuildings: (ids: string[]) => void;
}) {
  const params = useSearchParams();
  const [balance, setBalance] = useState<Balance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState(() => readBalance(params));
  const change = useCallback(
    (part: Partial<BalanceState>) =>
      setState((current) => ({ ...current, ...part })),
    []
  );
  useEffect(() => saveBalance(state), [state]);

  useEffect(() => {
    let cancelled = false;
    fetchHousingBalance()
      .then((result) => {
        if (!cancelled) setBalance(result);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const cities = useMemo(
    () =>
      [
        ...new Set([
          ...(balance?.communes.map(({ name }) => name) ?? []),
          ...(balance?.territories.map(({ city }) => city) ?? []),
        ]),
      ].toSorted((a, b) => a.localeCompare(b)),
    [balance]
  );
  // Une commune qui n'existe plus (ancienne adresse) : toutes
  const city = cities.includes(state.city) ? state.city : "";
  const { type, mode, reference, list } = state;
  const target = state.target ?? balance?.settings.target ?? null;
  // Texte en cours de saisie, partagé par les deux champs ; null tant que l'on n'y a pas touché
  const [targetText, setTargetText] = useState<string | null>(null);
  const targetInput = (id: string) => (
    <BalanceTarget
      id={id}
      text={targetText ?? String(target ?? "")}
      saved={balance?.settings.target ?? null}
      onChange={(text) => {
        setTargetText(text);
        change({ target: parseTarget(text) });
      }}
    />
  );
  const rankedAll = useMemo(
    () =>
      balance
        ? rankTerritories(
            balance.territories,
            mode,
            reference,
            target,
            balance.settings
          )
        : [],
    [balance, mode, reference, target]
  );
  const ranked = useMemo(
    () =>
      rankedAll.filter(
        ({ territory }) =>
          (!city || territory.city === city) &&
          (!type || territory.type === type)
      ),
    [rankedAll, city, type]
  );
  const included = useMemo(
    () => ranked.filter((item) => item.included).map((item) => item.territory),
    [ranked]
  );
  const stats = useMemo(() => balanceStats(included), [included]);
  const bins = useMemo(() => histogram(included), [included]);

  const [exporting, setExporting] = useState(false);
  const exportExcel = async () => {
    if (!balance) return;
    setExporting(true);
    try {
      const blob = await exportHousingBalance(
        balanceExport(balance, { ...state, city }, target, ranked, stats)
      );
      const day = new Date().toLocaleDateString("sv-SE");
      downloadFile(
        new File([blob], safeFileName(`bilan logements ${city} ${day}`, "xlsx"))
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const open = (next: string) => change({ list: next, search: "", page: 0 });
  const onPage = useCallback(
    ({ page, groups }: HousingFarPage) => {
      change({ page });
      onBuildings(groups.map(({ id }) => id));
    },
    [change, onBuildings]
  );

  if (error)
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Bilan indisponible"
        description={error}
      />
    );
  if (!balance) return <LoadingState message="Calcul du bilan..." />;

  const communes = balance.communes.filter(
    ({ name }) => !city || name === city
  );
  const minimums = included.filter(isMinimum).length;
  const share = ranked.length
    ? Math.round((100 * included.length) / ranked.length)
    : 0;
  return (
    <>
      <Card>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="balance-city">Commune</Label>
            <NativeSelect
              id="balance-city"
              value={city}
              onChange={(e) => change({ city: e.target.value })}
            >
              <option value="">Toutes les communes</option>
              {cities.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="balance-type">Type de territoire</Label>
            <NativeSelect
              id="balance-type"
              value={type}
              onChange={(e) =>
                change({ type: e.target.value as TerritoryType | "" })
              }
            >
              <option value="">Tous les types</option>
              {Object.values(TerritoryType).map((value) => (
                <option key={value} value={value}>
                  {TYPE_TRANSLATIONS[value]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="balance-reference">Comparer à</Label>
            <NativeSelect
              id="balance-reference"
              value={reference}
              onChange={(e) =>
                change({ reference: e.target.value as BalanceReference })
              }
            >
              {(Object.keys(BALANCE_REFERENCE) as BalanceReference[]).map(
                (value) => (
                  <option key={value} value={value}>
                    {BALANCE_REFERENCE[value]}
                  </option>
                )
              )}
            </NativeSelect>
          </div>
          {reference === "TARGET" && targetInput("balance-target")}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Territoires retenus</span>
            <Tabs
              value={mode}
              onValueChange={(value) => change({ mode: value as BalanceMode })}
            >
              <TabsList aria-label="Territoires retenus">
                <TabsTrigger value="STRICT">Strict</TabsTrigger>
                <TabsTrigger value="WIDE">Élargi</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <div className="flex items-end">
            <Button
              variant="outline"
              disabled={exporting}
              onClick={exportExcel}
            >
              <FileDown aria-hidden="true" />
              {exporting ? "Export en cours..." : "Exporter en Excel"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <BalanceHousing communes={communes} onOpen={open} />

      <Notice tone={minimums > 0 ? "warning" : "info"}>
        <strong>
          {included.length} {included.length > 1 ? "territoires" : "territoire"}{" "}
          sur {ranked.length} dans les statistiques ({share} %).
        </strong>{" "}
        {mode === "STRICT"
          ? "Seuls les territoires sans donnée manquante sont retenus."
          : minimums > 0
            ? `Pour ${minimums} d'entre eux, un bâtiment au moins a un nombre inconnu : leur total est un minimum.`
            : "Aucun nombre inconnu parmi eux."}
        {type && " Le type ne change pas les chiffres de logements ci-dessus."}
      </Notice>
      {reference === "TARGET" && target === null && (
        <Notice tone="warning">
          Indiquez un objectif pour classer les territoires.
        </Notice>
      )}

      <BalanceCategories
        ranked={ranked}
        limits={balance.settings}
        onOpen={open}
      />
      <BalanceMap
        ranked={ranked}
        selectedId={state.selected}
        onSelect={(selected) => change({ selected })}
      />
      {stats ? (
        <div className="grid items-start gap-6 *:min-w-0 lg:grid-cols-2">
          <BalanceDistribution bins={bins} stats={stats} onOpen={open} />
          <BalanceRanking ranked={ranked} onOpen={open} />
          <div className="lg:col-span-2">
            <BalanceComparison territories={included} onOpen={open} />
          </div>
        </div>
      ) : (
        <EmptyState
          icon={AlertTriangle}
          title="Aucun territoire à comparer"
          description={
            mode === "STRICT"
              ? "Aucun n'est complet avec ces filtres : essayez le mode élargi."
              : "Aucun n'a de nombre de logements utilisable avec ces filtres."
          }
        />
      )}

      <BalanceSimulation
        communes={communes}
        territories={balance.territories}
        target={target}
        targetInput={targetInput("simulation-target")}
        perimeter={state.perimeter}
        limits={balance.settings}
        onPerimeter={(perimeter) => change({ perimeter })}
        onOpen={open}
      />

      <BalanceListDialog
        list={list}
        territories={list ? territoryList(list, ranked, bins, rankedAll) : null}
        city={city}
        search={state.search}
        page={state.page}
        resumeId={resumeId}
        onSearch={(search) => change({ search })}
        onPage={onPage}
        onClose={() => change({ list: null, search: "", page: 0 })}
      />
    </>
  );
}

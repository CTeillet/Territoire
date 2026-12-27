"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  ChartColumn,
  List,
  MapIcon,
} from "lucide-react";
import { HousingBalance } from "@/components/housing/balance/housing-balance";
import { FarHousing } from "@/components/housing/far-housing";
import { HousingGroupList } from "@/components/housing/housing-group-list";
import { HousingMap } from "@/components/housing/map/housing-map";
import { HousingSuspendedList } from "@/components/housing/housing-suspended-list";
import { HousingSource } from "@/components/housing/housing-source";
import {
  EmptyState,
  LoadingState,
  PageContainer,
  PageHeader,
} from "@/components/shared/page-layout";
import { SearchInput } from "@/components/shared/search-input";
import { StatCard } from "@/components/shared/ui/stat-card";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { fetchHousingControl } from "@/lib/housing-api";
import { BALANCE_VIEW } from "@/lib/housing-balance";
import { housingMapTarget } from "@/lib/housing-map-state";
import { filterBySearch } from "@/lib/search";
import {
  readHousingReview,
  resumeHousingReview,
  saveHousingReview,
} from "@/lib/housing-review";
import {
  HOUSING_FILTER,
  HousingControl,
  HousingFilter,
  HousingGroup,
  housingLabel,
  matchesHousingFilter,
} from "@/models/housing";
import { canManageSettings } from "@/models/role";

type View = "list" | "map" | "balance";
const VIEWS: View[] = ["list", "map", "balance"];
type Category =
  "shared" | "overflow" | "nearby" | "business" | "corrected" | "review";

/** Onglets où les sources aident à décider ; ailleurs, il n'y a rien à répartir. */
const FILTERED: Category[] = ["shared", "overflow", "corrected", "review"];

/** Logements non attribués : le reste seulement pour un bâtiment réparti en partie. */
const housingOf = (groups: HousingGroup[]) =>
  groups.reduce(
    (sum, group) =>
      sum +
      ((group.correction?.kind === "DISTRIBUTION"
        ? group.correction.remainder
        : group.housingCount) ?? 0),
    0
  );

/** Contrôle de l'estimation des logements : bâtiments qui ne sont comptés dans aucun territoire, et pourquoi. */
export default function HousingControlPage() {
  return (
    <Suspense>
      <HousingControlContent />
    </Suspense>
  );
}

function HousingControlContent() {
  const router = useRouter();
  const { isAuthenticated, user } = useAuth();
  const allowed = isAuthenticated && canManageSettings(user?.role);
  const [control, setControl] = useState<HousingControl | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Au retour d'une fiche, la liste reprend où elle en était
  const [review, setReview] = useState(readHousingReview);
  // « Voir sur la carte » depuis une fiche ; demandé une seule fois, pas à chaque retour sur la page
  const params = useSearchParams();
  const [target, setTarget] = useState(() => housingMapTarget(params));
  useEffect(() => {
    if (housingMapTarget(params))
      window.history.replaceState(null, "", window.location.pathname);
  }, [params]);
  const [view, setView] = useState<View>(
    target
      ? "map"
      : params.get("vue") === BALANCE_VIEW
        ? "balance"
        : (VIEWS.find((value) => value === review?.view) ?? "list")
  );
  /** Bâtiments affichés par le bilan, null s'il n'en a pas montré. */
  const [balanceIds, setBalanceIds] = useState<string[] | null>(null);
  // Même page, autre adresse : « Voir sur la carte » depuis le bilan, ou retour en arrière vers lui
  const [handled, setHandled] = useState(params);
  if (params !== handled) {
    setHandled(params);
    const asked = housingMapTarget(params);
    if (asked) {
      setTarget(asked);
      setView("map");
    } else if (params.get("vue") === BALANCE_VIEW) {
      setTarget(null);
      setView("balance");
    }
  }
  /** Bâtiments à parcourir sur la carte, null tant qu'elle ne les connaît pas. */
  const [queue, setQueue] = useState<string[] | null>(null);
  const [category, setCategory] = useState<Category>(
    (review?.category as Category) ?? "shared"
  );
  const [filter, setFilter] = useState<HousingFilter>(
    (review?.filter as HousingFilter) ?? "ALL"
  );
  const [search, setSearch] = useState(review?.search ?? "");
  const [showFar, setShowFar] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) router.push("/login");
    else if (!allowed) router.push("/territoires");
  }, [isAuthenticated, allowed, router]);

  // Relu après un rattachement
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    fetchHousingControl()
      .then((result) => {
        if (!cancelled) setControl(result);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [allowed, version]);

  const filtered = FILTERED.includes(category);
  const found = useMemo(
    () =>
      control
        ? filterBySearch(control[category], search, (group) => [
            ...group.addresses,
            ...group.territories.map((territory) => territory.name),
            group.id,
          ])
        : [],
    [control, category, search]
  );
  const shown = useMemo(
    () =>
      filtered
        ? found.filter((group) => matchesHousingFilter(group, filter))
        : found,
    [found, filtered, filter]
  );
  // Bâtiments sur lesquels portent les filtres, chacun une fois
  const pending = useMemo(
    () => [
      ...new Map(
        FILTERED.flatMap((value) => control?.[value] ?? []).map((group) => [
          group.id,
          group,
        ])
      ).values(),
    ],
    [control]
  );
  const mapGroups = useMemo(
    () => pending.filter((group) => matchesHousingFilter(group, filter)),
    [pending, filter]
  );
  const resumeId = resumeHousingReview(
    review,
    shown.map(({ id }) => id)
  );

  useEffect(() => {
    if (!control) return;
    const map = view === "map";
    if (view === "balance") {
      saveHousingReview({
        view,
        category,
        filter,
        search,
        ids: balanceIds ?? review?.ids ?? [],
        last: review?.last ?? null,
      });
      return;
    }
    saveHousingReview({
      view,
      category,
      filter,
      search,
      // Les fiches suivent l'ordre de la carte ou de la liste, selon d'où l'on vient
      ids: map ? (queue ?? review?.ids ?? []) : shown.map(({ id }) => id),
      last: map ? (queue ? null : (review?.last ?? null)) : resumeId,
    });
  }, [
    control,
    view,
    category,
    filter,
    search,
    shown,
    resumeId,
    queue,
    balanceIds,
    review,
  ]);

  /** Un autre onglet, filtre ou recherche : la liste repart du début. */
  const change = (apply: () => void) => {
    setReview(null);
    apply();
  };

  if (!allowed) return null;

  const header = (
    <PageHeader
      title="Contrôle des logements"
      description="Bâtiments à vérifier ou à répartir, et équilibre des territoires"
    />
  );
  if (error || !control) {
    return (
      <PageContainer>
        {header}
        {error ? (
          <EmptyState
            icon={AlertTriangle}
            title="Contrôle indisponible"
            description={error}
          />
        ) : (
          <LoadingState message="Calcul des logements..." />
        )}
      </PageContainer>
    );
  }

  const { overview } = control;
  if (!overview.source) {
    return (
      <PageContainer>
        {header}
        <EmptyState
          icon={Building2}
          title={
            overview.enabled
              ? "Aucune donnée de logements"
              : "Estimation désactivée"
          }
          description={
            overview.enabled
              ? "Les données de la BDNB se chargent depuis le serveur (README > Estimation des logements)."
              : "Elle s'active dans Paramètres > Réglages."
          }
        />
      </PageContainer>
    );
  }

  const categories: { value: Category; label: string; help: string }[] = [
    {
      value: "shared",
      label: "À répartir",
      help: "À cheval sur plusieurs territoires. Le pourcentage est la part du bâtiment au sol dans chaque territoire, pas celle des logements.",
    },
    {
      value: "overflow",
      label: "Débords",
      help: `Dans un seul territoire, mais à moins de ${overview.coveragePercent} %.`,
    },
    {
      value: "nearby",
      label: "Hors territoire",
      help: `Dans aucun territoire, à ${overview.nearbyMeters} m au plus de l'un d'eux.`,
    },
    {
      value: "business",
      label: "Zones d'activités",
      help: "Bâtiments avec logements dans une zone d'activités, à vérifier.",
    },
    {
      value: "corrected",
      label: "Corrigés",
      help: "Bâtiments dont le nombre de logements, la répartition ou l'exclusion a été décidé à la main.",
    },
    {
      value: "review",
      label: "À revoir",
      help: "Corrections toujours appliquées, mais dont le bâtiment ou les territoires ont changé depuis.",
    },
  ];
  const countOf = (value: Category) =>
    control[value].length + (value === "review" ? control.suspended.length : 0);
  const counted = overview.territories.reduce(
    (sum, territory) => sum + (territory.housingCount ?? 0),
    0
  );

  const searchInput = (
    <SearchInput
      value={search}
      onChange={(value) => change(() => setSearch(value))}
      placeholder="Rechercher une adresse, un territoire..."
      label="Rechercher un bâtiment"
    />
  );
  const filterSelect = (groups: HousingGroup[]) => (
    <Select
      value={filter}
      onValueChange={(value) => change(() => setFilter(value as HousingFilter))}
    >
      <SelectTrigger aria-label="Filtrer" className="w-full md:w-80">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(HOUSING_FILTER) as HousingFilter[]).map((value) => (
          <SelectItem key={value} value={value}>
            {HOUSING_FILTER[value]} (
            {
              groups.filter((group) => matchesHousingFilter(group, value))
                .length
            }
            )
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <PageContainer>
      {header}
      <Tabs
        value={view}
        onValueChange={(value) =>
          change(() => {
            setView(value as View);
            setTarget(null);
            // Le bilan garde ses filtres dans l'adresse
            window.history.replaceState(null, "", window.location.pathname);
          })
        }
        className="w-fit"
      >
        <TabsList aria-label="Affichage">
          <TabsTrigger value="list">
            <List aria-hidden="true" />
            Liste
          </TabsTrigger>
          <TabsTrigger value="map">
            <MapIcon aria-hidden="true" />
            Carte
          </TabsTrigger>
          <TabsTrigger value="balance">
            <ChartColumn aria-hidden="true" />
            Bilan
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {view === "balance" ? (
        <>
          <HousingBalance
            resumeId={review?.last ?? null}
            onBuildings={setBalanceIds}
          />
          <HousingSource overview={overview} />
        </>
      ) : view === "map" ? (
        <>
          <HousingMap
            search={search}
            filter={filter}
            groups={mapGroups}
            review={review}
            target={target}
            onQueue={setQueue}
            onChanged={() => setVersion((current) => current + 1)}
            toolbar={
              <div className="flex flex-col gap-2 md:flex-row md:items-center">
                <div className="flex-1">{searchInput}</div>
                {filterSelect(pending)}
              </div>
            }
          />
          <HousingSource overview={overview} />
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              title="Logements comptés"
              value={counted.toLocaleString("fr-FR")}
            />
            <StatCard
              title="À répartir"
              value={housingOf(control.shared).toLocaleString("fr-FR")}
            />
            <StatCard
              title="Débords à vérifier"
              value={housingOf(control.overflow).toLocaleString("fr-FR")}
            />
            <StatCard
              title={`Hors territoire, à ${overview.nearbyMeters} m au plus`}
              value={housingOf(control.nearby).toLocaleString("fr-FR")}
            />
          </div>
          <HousingSource overview={overview} />

          <Tabs
            value={category}
            onValueChange={(value) =>
              change(() => setCategory(value as Category))
            }
          >
            {/* Téléphone : les onglets ne tiennent pas sur la largeur, une liste déroulante les remplace */}
            <Select
              value={category}
              onValueChange={(value) =>
                change(() => setCategory(value as Category))
              }
            >
              <SelectTrigger
                aria-label="Catégorie"
                className="w-full md:hidden"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label} ({countOf(value)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <TabsList className="hidden md:inline-flex">
              {categories.map(({ value, label }) => (
                <TabsTrigger key={value} value={value}>
                  {label} ({countOf(value)})
                </TabsTrigger>
              ))}
            </TabsList>
            {searchInput}
            {filtered && filterSelect(found)}
            {categories.map(({ value, help }) => (
              <TabsContent key={value} value={value}>
                <Card>
                  <CardContent className="space-y-3">
                    <p className="text-sm text-muted-foreground">{help}</p>
                    {filtered && filter !== "ALL" && shown.length > 0 && (
                      <p className="text-sm font-medium">
                        {shown.length.toLocaleString("fr-FR")}{" "}
                        {shown.length > 1 ? "bâtiments" : "bâtiment"},{" "}
                        {housingLabel(housingOf(shown))}
                      </p>
                    )}
                    <HousingGroupList
                      key={`${search}-${filter}`}
                      groups={shown}
                      resumeId={resumeId}
                      emptyMessage={
                        filtered && filter !== "ALL"
                          ? "Aucun bâtiment avec ce filtre."
                          : "Aucun bâtiment."
                      }
                    />
                    {value === "review" && control.suspended.length > 0 && (
                      <HousingSuspendedList
                        items={control.suspended}
                        onMoved={() => setVersion((current) => current + 1)}
                      />
                    )}
                    {value === "nearby" && (
                      <div className="space-y-3 border-t pt-4">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id="show-far"
                            checked={showFar}
                            onCheckedChange={(checked) =>
                              setShowFar(checked === true)
                            }
                          />
                          <Label htmlFor="show-far">
                            Afficher aussi les bâtiments à plus de{" "}
                            {overview.nearbyMeters} m
                          </Label>
                        </div>
                        {showFar && <FarHousing search={search.trim()} />}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            ))}
          </Tabs>
        </>
      )}
    </PageContainer>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { HousingAddresses } from "@/components/housing/housing-addresses";
import {
  groupStates,
  HousingStateBadge,
} from "@/components/housing/housing-badges";
import { HousingBreakdown } from "@/components/housing/housing-breakdown";
import { HousingCorrectionForm } from "@/components/housing/housing-correction-form";
import { HousingHypothesisCard } from "@/components/housing/housing-hypothesis-card";
import { HousingSourcesTable } from "@/components/housing/housing-sources-table";
import { Notice } from "@/components/shared/notice";
import {
  EmptyState,
  LoadingState,
  PageContainer,
  PageHeader,
} from "@/components/shared/page-layout";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import {
  fetchHousingGroup,
  saveHousingCorrection,
  withdrawHousingCorrection,
} from "@/lib/housing-api";
import {
  hasRelief,
  readRelief,
  saveRelief,
} from "@/lib/housing-building-relief";
import { heightLabel } from "@/lib/housing-map";
import { housingMapUrl } from "@/lib/housing-map-state";
import {
  housingBuildingUrl,
  housingReviewPosition,
  readHousingReview,
  saveHousingReview,
} from "@/lib/housing-review";
import { hasWebGL } from "@/lib/ign-plan";
import {
  closeTerritories,
  correctionText,
  HOUSING_ORIGIN,
  HOUSING_REVIEW,
  HousingCorrection,
  HousingGroupDetail,
  HousingHypothesis,
  housingLabel,
  positionText,
} from "@/models/housing";
import { canManageSettings } from "@/models/role";

const HousingBuildingMap = dynamic(
  () => import("@/components/housing/housing-building-map"),
  { ssr: false }
);

const HousingBuildingRelief = dynamic(
  () => import("@/components/housing/housing-building-relief"),
  { ssr: false }
);

const BACK = {
  href: "/territoires/logements",
  label: "Contrôle des logements",
};

const formatDate = (value: string) =>
  new Date(value).toLocaleString("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
  });

const END_REASON = {
  REPLACED: "Remplacée",
  WITHDRAWN: "Retirée",
  MOVED: "Rattachée à un autre bâtiment",
};

function CorrectionSummary({ correction }: { correction: HousingCorrection }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="font-medium">{correctionText(correction)}</p>
      <p>Motif : {correction.reason}</p>
      <p className="text-muted-foreground">
        {HOUSING_ORIGIN[correction.origin]} · {correction.author}, le{" "}
        {formatDate(correction.createdAt)}
      </p>
      {correction.endedAt && correction.endReason && (
        <p className="text-muted-foreground">
          {END_REASON[correction.endReason]} par {correction.endedBy}, le{" "}
          {formatDate(correction.endedAt)}
        </p>
      )}
    </div>
  );
}

/** Pourquoi il n'y a aucune répartition à montrer, null s'il y en a. */
function nothingToShow({
  group,
  hypotheses,
}: HousingGroupDetail): string | null {
  if (group.placement === "ASSIGNED")
    return "Compté en entier dans son territoire : rien à répartir.";
  if (group.placement === "NEARBY" || group.placement === "FAR")
    return "Hors de tout territoire : rien à répartir.";
  if (hypotheses.length > 0) return null;
  if (group.insights.includes("NO_DATA"))
    return "Aucune donnée complémentaire : ni l'IGN, ni l'Arcep, ni Enedis ne donnent de nombre pour ce bâtiment.";
  if (group.insights.includes("UNLOCATED"))
    return "Aucune proposition : les sources ont des nombres, mais aucun logement ne peut être situé dans un seul territoire. Le détail ci-dessus dit pourquoi.";
  return "Aucune répartition proposée pour ce bâtiment.";
}

/** Fiche d'un bâtiment : où il est, ce que disent les sources, et ce qui a été décidé à la main. */
export default function HousingBuildingPage() {
  const { batiment } = useParams<{ batiment: string }>();
  const groupId = decodeURIComponent(batiment);
  // Un bâtiment à l'autre : tout repart de zéro
  return <HousingBuilding key={groupId} groupId={groupId} />;
}

function HousingBuilding({ groupId }: { groupId: string }) {
  const router = useRouter();
  const { isAuthenticated, user } = useAuth();
  const allowed = isAuthenticated && canManageSettings(user?.role);
  const [detail, setDetail] = useState<HousingGroupDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hypothesis, setHypothesis] = useState<HousingHypothesis | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [position] = useState(() => housingReviewPosition(groupId));
  // Gardé d'un bâtiment à l'autre
  const [relief, setRelief] = useState(readRelief);
  const formCard = useRef<HTMLDivElement>(null);

  // Pour reprendre la liste à cet endroit
  useEffect(() => {
    const review = readHousingReview();
    if (review?.ids.includes(groupId))
      saveHousingReview({ ...review, last: groupId });
  }, [groupId]);

  useEffect(() => {
    if (!isAuthenticated) router.push("/login");
    else if (!allowed) router.push("/territoires");
  }, [isAuthenticated, allowed, router]);

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    fetchHousingGroup(groupId)
      .then((result) => {
        if (!cancelled) setDetail(result);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [allowed, groupId]);

  const reliefPossible = useMemo(
    () => detail !== null && hasRelief(detail) && hasWebGL(),
    [detail]
  );

  if (!allowed) return null;
  if (error || !detail) {
    return (
      <PageContainer>
        <PageHeader title="Bâtiment" back={BACK} />
        {error ? (
          <EmptyState
            icon={AlertTriangle}
            title="Bâtiment indisponible"
            description={error}
          />
        ) : (
          <LoadingState message="Chargement du bâtiment..." />
        )}
      </PageContainer>
    );
  }

  const { group, sources, hypotheses, breakdown, history } = detail;
  const { correction } = group;
  const nothing = nothingToShow(detail);

  // Remplace la fiche dans l'historique : « Retour » ramène à la liste
  const open = (id: string) => router.replace(housingBuildingUrl(id));

  const onSaved = (result: HousingGroupDetail, goNext = false) => {
    if (goNext && position?.next) {
      open(position.next);
      return;
    }
    setDetail(result);
    setHypothesis(null);
  };

  const run = async (
    action: () => Promise<HousingGroupDetail>,
    done: string
  ) => {
    setBusy(true);
    try {
      onSaved(await action());
      toast.success(done);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const confirm = (current: HousingCorrection) =>
    run(
      () =>
        saveHousingCorrection(group.id, {
          expectedId: current.id,
          kind: current.kind,
          total: current.kind === "EXCLUSION" ? null : current.total,
          outside: current.outside,
          parts: current.parts.map(({ territoryId, housingCount }) => ({
            territoryId,
            housingCount,
          })),
          reason: current.reason,
          origin: null,
        }),
      "Correction confirmée"
    );

  const withdraw = (current: HousingCorrection) =>
    run(async () => {
      await withdrawHousingCorrection(current.id);
      return fetchHousingGroup(group.id);
    }, "Correction retirée");

  return (
    <PageContainer>
      <PageHeader
        title={group.addresses[0] ?? "Bâtiment sans adresse"}
        description={
          group.addresses.length > 1 && (
            <HousingAddresses addresses={group.addresses.slice(1)} />
          )
        }
        back={BACK}
        actions={
          position && (
            <>
              <span className="text-sm text-muted-foreground">
                {position.index + 1} sur {position.count}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={!position.previous}
                onClick={() => open(position.previous!)}
              >
                <ChevronLeft aria-hidden="true" />
                Précédent
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!position.next}
                onClick={() => open(position.next!)}
              >
                Suivant
                <ChevronRight aria-hidden="true" />
              </Button>
            </>
          )
        }
      />
      <div className="flex flex-wrap gap-2">
        {groupStates(group).map((state) => (
          <HousingStateBadge key={state} state={state} />
        ))}
        <Badge variant={group.housingCount === null ? "neutral" : "info"}>
          {group.housingCount === null
            ? "Nombre inconnu"
            : housingLabel(group.housingCount)}
        </Badge>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 *:min-w-0">
        <Card>
          <CardHeader>
            <CardTitle>Emplacement</CardTitle>
            <CardAction className="flex flex-wrap justify-end gap-2">
              {reliefPossible && (
                <Button
                  variant={relief ? "default" : "outline"}
                  size="sm"
                  aria-pressed={relief}
                  onClick={() => {
                    setRelief(!relief);
                    saveRelief(!relief);
                  }}
                >
                  Relief
                </Button>
              )}
              <Button asChild variant="outline" size="sm">
                <Link href={housingMapUrl({ batiment: group.id })}>
                  Voir sur la carte
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-3">
            {reliefPossible && relief ? (
              <HousingBuildingRelief detail={detail} />
            ) : (
              <HousingBuildingMap detail={detail} />
            )}
            <ul className="text-sm">
              {closeTerritories(detail).map((territory) => (
                <li key={territory.id}>
                  {territory.name} ({territory.city}) :{" "}
                  {positionText(territory)}
                  {territory.distanceMeters === 0 && " du bâtiment au sol"}
                  {territory.business && ", zone d'activités"}
                </li>
              ))}
              {detail.territories.length === 0 && (
                <li>Aucun territoire à moins de 200 m.</li>
              )}
            </ul>
            <p className="text-xs break-all text-muted-foreground">
              {[
                group.usage,
                `${group.area.toLocaleString("fr-FR")} m² au sol`,
                breakdown.constructions.length > 0 &&
                  heightLabel(breakdown.constructions),
                group.fictiveGeometry && "emplacement approximatif",
                group.id,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Sources et propositions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <HousingSourcesTable sources={sources} correction={correction} />
              <HousingBreakdown breakdown={breakdown} />
              {nothing ? (
                <p className="text-sm text-muted-foreground">{nothing}</p>
              ) : (
                hypotheses.map((item) => (
                  <HousingHypothesisCard
                    key={item.origin}
                    hypothesis={item}
                    onUse={() => {
                      setHypothesis(item);
                      formCard.current?.scrollIntoView?.({
                        behavior: "smooth",
                      });
                    }}
                  />
                ))
              )}
            </CardContent>
          </Card>

          <Card ref={formCard} className="scroll-mt-20">
            <CardHeader>
              <CardTitle>Correction manuelle</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {correction && (
                <div className="space-y-3 border-b pb-4">
                  {correction.reviews.length > 0 && (
                    <Notice tone="warning">
                      <p className="font-medium">
                        À revoir, mais toujours appliquée :
                      </p>
                      {correction.reviews.map((review) => (
                        <p key={review}>{HOUSING_REVIEW[review]}</p>
                      ))}
                    </Notice>
                  )}
                  <CorrectionSummary correction={correction} />
                  <div className="flex flex-wrap gap-2">
                    {correction.reviews.length > 0 &&
                      correction.gone.length === 0 && (
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() => confirm(correction)}
                        >
                          Confirmer telle quelle
                        </Button>
                      )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setWithdrawing(true)}
                    >
                      Retirer la correction
                    </Button>
                  </div>
                  <AlertDialog open={withdrawing} onOpenChange={setWithdrawing}>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          Retirer la correction
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          Le bâtiment revient au calcul automatique. La
                          correction reste visible dans l&apos;historique.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Annuler</AlertDialogCancel>
                        <AlertDialogAction onClick={() => withdraw(correction)}>
                          Retirer
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              )}
              {hypothesis && (
                <Notice>
                  {hypothesis.proposal ? "Proposition" : "Hypothèse"} reprise
                  ci-dessous : elle ne compte qu&apos;une fois enregistrée.
                  {!hypothesis.proposal &&
                    " Elle le sera comme une saisie manuelle."}
                </Notice>
              )}
              <HousingCorrectionForm
                key={`${correction?.id}-${hypothesis?.origin}`}
                detail={detail}
                hypothesis={hypothesis}
                hasNext={Boolean(position?.next)}
                onSaved={onSaved}
              />
            </CardContent>
          </Card>
        </div>
      </div>

      {history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Anciennes corrections</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {history.map((item) => (
                <li key={item.id} className="py-3">
                  <CorrectionSummary correction={item} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}

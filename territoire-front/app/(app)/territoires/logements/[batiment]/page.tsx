"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { HousingAddresses } from "@/components/housing/housing-addresses";
import { HousingCorrectionForm } from "@/components/housing/housing-correction-form";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import {
  fetchHousingGroup,
  saveHousingCorrection,
  withdrawHousingCorrection,
} from "@/lib/housing-api";
import {
  closeTerritories,
  correctionText,
  distributionText,
  HOUSING_ORIGIN,
  HOUSING_RELIABILITY,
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

/** Fiche d'un bâtiment : où il est, ce que disent les sources, et ce qui a été décidé à la main. */
export default function HousingBuildingPage() {
  const { batiment } = useParams<{ batiment: string }>();
  const groupId = decodeURIComponent(batiment);
  const router = useRouter();
  const { isAuthenticated, user } = useAuth();
  const allowed = isAuthenticated && canManageSettings(user?.role);
  const [detail, setDetail] = useState<HousingGroupDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hypothesis, setHypothesis] = useState<HousingHypothesis | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);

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

  const { group, sources, hypotheses, history } = detail;
  const { correction } = group;

  const onSaved = (result: HousingGroupDetail) => {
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
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Emplacement</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <HousingBuildingMap detail={detail} />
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
              {sources.map((source) => (
                <div
                  key={source.name}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <span>
                    {source.name} {source.vintage}{" "}
                    <span className="text-muted-foreground">
                      (chargée le {formatDate(source.loadedAt)})
                    </span>
                  </span>
                  <Badge
                    variant={source.housingCount === null ? "neutral" : "info"}
                  >
                    {source.housingCount === null
                      ? "Nombre inconnu"
                      : housingLabel(source.housingCount)}
                  </Badge>
                </div>
              ))}
              {hypotheses.map((item) => {
                const reliability = HOUSING_RELIABILITY[item.reliability];
                return (
                  <div
                    key={item.origin}
                    className="space-y-2 rounded-md border p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {HOUSING_ORIGIN[item.origin]} {item.vintage}
                      </span>
                      <Badge variant={reliability.tone}>
                        {reliability.label}
                      </Badge>
                    </div>
                    <p>{distributionText(item)}</p>
                    {item.conflicts.map((conflict) => (
                      <Notice key={conflict} tone="warning">
                        {conflict}
                      </Notice>
                    ))}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setHypothesis(item)}
                    >
                      Reprendre dans la correction
                    </Button>
                  </div>
                );
              })}
              {hypotheses.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Aucune répartition proposée pour ce bâtiment.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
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
                  Proposition reprise ci-dessous : elle ne compte qu&apos;une
                  fois enregistrée.
                </Notice>
              )}
              <HousingCorrectionForm
                key={`${correction?.id}-${hypothesis?.origin}`}
                detail={detail}
                hypothesis={hypothesis}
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

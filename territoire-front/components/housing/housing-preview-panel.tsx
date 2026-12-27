import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/shared/notice";
import { HousingCount } from "@/components/housing/housing-count";
import {
  HOUSING_PREVIEW_COLOR,
  housingLabel,
  HousingPreview,
  previewGroup,
  PreviewGroup,
} from "@/models/housing";
import { cn } from "@/lib/utils";

const buildings = (count: number) =>
  `${count} ${count > 1 ? "bâtiments" : "bâtiment"}`;

const signed = (count: number) =>
  `${count > 0 ? "+" : "−"}${Math.abs(count).toLocaleString("fr-FR")}`;

/** Une ligne par sort des bâtiments, dans la couleur qu'ils ont sur la carte. */
function lines({ buildings: all }: HousingPreview) {
  const of = (group: PreviewGroup) =>
    all.filter((building) => previewGroup(building) === group);
  const shared = of("TO_DISTRIBUTE");
  const neighbours = [...new Set(shared.flatMap((item) => item.sharedWith))];
  const text: Record<PreviewGroup, string> = {
    COUNTED: `${buildings(of("COUNTED").length)} en plus dans le total`,
    TO_DISTRIBUTE: `${buildings(shared.length)} à répartir${
      neighbours.length > 0 ? ` avec ${neighbours.join(", ")}` : ""
    }, non compté${shared.length > 1 ? "s" : ""}`,
    OVERFLOW: `${buildings(of("OVERFLOW").length)} en partie hors du territoire, à vérifier`,
    UNKNOWN: `${buildings(of("UNKNOWN").length)} sans nombre de logements connu`,
    LEAVING: `${buildings(of("LEAVING").length)} hors du territoire désormais`,
  };
  return (Object.keys(text) as PreviewGroup[])
    .filter((group) => of(group).length > 0)
    .map((group) => ({ group, text: text[group] }));
}

function Estimate({ preview }: { preview: HousingPreview }) {
  const { before, after, neighbours, city, cityMedian, cityTerritories } =
    preview;
  if (after.status === "EXCLUDED")
    return <p>Zone d&apos;activités : hors de l&apos;estimation.</p>;
  const changes = preview.buildings.length > 0;
  const difference =
    before.housingCount !== null && after.housingCount !== null
      ? after.housingCount - before.housingCount
      : 0;
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        {changes && (
          <>
            <HousingCount housing={before} />
            <span aria-label="devient">→</span>
          </>
        )}
        <HousingCount housing={after} />
        {difference !== 0 && <span>({signed(difference)})</span>}
        <span className="font-normal">
          {changes ? "logements estimés" : "Rien ne change pour les logements"}
        </span>
      </p>
      <ul className="space-y-1">
        {lines(preview).map(({ group, text }) => (
          <li key={group} className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-1 size-3 shrink-0 rounded-sm"
              style={{ backgroundColor: HOUSING_PREVIEW_COLOR[group] }}
            />
            {text}
          </li>
        ))}
        {neighbours.map(({ id, name, before: from, after: to }) => (
          <li key={id}>
            Territoire {name} : {from ?? "inconnu"} → {to ?? "inconnu"}
          </li>
        ))}
      </ul>
      {cityMedian !== null && (
        <p className="text-xs text-muted-foreground">
          Médiane à {city} : {housingLabel(cityMedian)} ({cityTerritories}{" "}
          {cityTerritories > 1
            ? "territoires à l'estimation complète"
            : "territoire à l'estimation complète"}
          )
        </p>
      )}
    </div>
  );
}

/** Aperçu posé sur la carte (dessous sur mobile, où il cacherait le tracé) pendant le dessin, puis confirmation du pâté ajouté ou retiré. */
export function HousingPreviewPanel({
  mode,
  preview,
  error,
  loading,
  saving,
  onConfirm,
  onCancel,
}: {
  /** drawing : tracé en cours, rien à confirmer encore. */
  mode: "drawing" | "draft" | "removal";
  preview: HousingPreview | null;
  error: string | null;
  loading: boolean;
  saving: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const buttons = useRef<HTMLDivElement>(null);
  const ready = preview !== null || error !== null;
  // Sur mobile, les boutons passeraient sous la barre d'onglets
  useEffect(() => {
    if (mode !== "drawing")
      buttons.current?.scrollIntoView?.({ block: "nearest" });
  }, [mode, ready]);

  // Sans données de logements, le tracé en cours n'a rien à montrer
  if (mode === "drawing" && !preview && !error) return null;
  return (
    <section
      aria-label="Aperçu du pâté"
      className="mt-2 space-y-3 rounded-xl border bg-card p-3 text-sm text-card-foreground md:absolute md:bottom-6 md:left-3 md:z-10 md:mt-0 md:max-h-[60%] md:w-96 md:overflow-y-auto md:shadow-lg"
    >
      {mode !== "drawing" && (
        <div>
          <h2 className="font-semibold">
            {mode === "draft" ? "Nouveau pâté" : "Supprimer ce pâté ?"}
          </h2>
          {mode === "draft" && (
            <p className="text-muted-foreground">
              Pas encore enregistré : ses points se déplacent sur la carte.
            </p>
          )}
        </div>
      )}
      <div aria-live="polite" className={cn(loading && "opacity-60")}>
        {preview && <Estimate preview={preview} />}
        {!preview && loading && <p>Calcul des logements...</p>}
        {error && <Notice tone="warning">{error}</Notice>}
      </div>
      {mode !== "drawing" && (
        <div ref={buttons} className="flex scroll-mb-28 flex-wrap gap-2">
          <Button
            size="sm"
            variant={mode === "removal" ? "destructive" : "default"}
            disabled={saving}
            onClick={onConfirm}
          >
            {mode === "draft" ? "Enregistrer le pâté" : "Supprimer le pâté"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={onCancel}
          >
            Annuler
          </Button>
        </div>
      )}
    </section>
  );
}

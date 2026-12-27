"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Notice } from "@/components/shared/notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { saveHousingCorrection } from "@/lib/housing-api";
import {
  closeTerritories,
  HOUSING_ORIGIN,
  HousingCorrectionKind,
  HousingGroupDetail,
  HousingHypothesis,
  housingLabel,
} from "@/models/housing";
import { fetchTerritories } from "@/store/slices/territory-slice";
import { useAppDispatch, useAppSelector } from "@/store/store";

const KINDS: { value: HousingCorrectionKind; label: string }[] = [
  { value: "DISTRIBUTION", label: "Attribuer à un ou plusieurs territoires" },
  { value: "TOTAL", label: "Corriger seulement le nombre de logements" },
  { value: "EXCLUSION", label: "Exclure le bâtiment de l'estimation" },
];

interface Row {
  id: string;
  name: string;
  value: string;
}

/** Vide : 0 ; null si la saisie n'est pas un nombre entier positif. */
const parse = (value: string): number | null => {
  if (value.trim() === "") return 0;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : null;
};

/** Sans toucher aux noms propres : « adresses (Arcep) ». */
const decapitalize = (label: string) =>
  label.charAt(0).toLowerCase() + label.slice(1);

const text = (count: number | null | undefined) => (count ? String(count) : "");

/**
 * Saisie d'une correction, préremplie par celle en vigueur ou par une proposition. À remonter (key) quand l'une ou
 * l'autre change.
 */
export function HousingCorrectionForm({
  detail,
  hypothesis,
  hasNext,
  onSaved,
}: {
  detail: HousingGroupDetail;
  hypothesis: HousingHypothesis | null;
  /** Un autre bâtiment suit dans la liste d'où vient celui-ci. */
  hasNext: boolean;
  onSaved: (detail: HousingGroupDetail, goNext: boolean) => void;
}) {
  const { group, territories } = detail;
  const current = group.correction;
  const from = hypothesis ?? current;
  const dispatch = useAppDispatch();
  const all = useAppSelector((state) => state.territories.territoriesGeojson);

  const [kind, setKind] = useState<HousingCorrectionKind>(
    hypothesis ? "DISTRIBUTION" : (current?.kind ?? "DISTRIBUTION")
  );
  const total0 = hypothesis ? hypothesis.total : group.housingCount;
  const [total, setTotal] = useState(total0 === null ? "" : String(total0));
  const [outside, setOutside] = useState(text(from?.outside));
  const [reason, setReason] = useState(
    hypothesis
      ? `${hypothesis.proposal ? "Proposition acceptée" : "Hypothèse reprise"} : ${decapitalize(HOUSING_ORIGIN[hypothesis.origin])}`
      : (current?.reason ?? "")
  );
  const [rows, setRows] = useState<Row[]>(() => {
    const parts = (from?.parts ?? []).filter(
      (part) => hypothesis || !current?.gone.includes(part.territoryId)
    );
    const near = closeTerritories(detail).filter(
      (territory) => !territory.business
    );
    return [
      ...near.map(({ id, name }) => ({
        id,
        name,
        value: text(parts.find((p) => p.territoryId === id)?.housingCount),
      })),
      ...parts
        .filter((part) => !near.some(({ id }) => id === part.territoryId))
        .map((part) => ({
          id: part.territoryId,
          name: part.territoryName,
          value: String(part.housingCount),
        })),
    ];
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!all) dispatch(fetchTerritories());
  }, [all, dispatch]);

  const others = (all?.features ?? [])
    .map(({ properties }) => properties)
    .filter(
      ({ id }) =>
        !rows.some((row) => row.id === id) &&
        !territories.some(
          (territory) => territory.business && territory.id === id
        )
    )
    .sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true }));

  const totalCount = total.trim() === "" ? null : parse(total);
  const counts = rows.map((row) => parse(row.value));
  const outsideCount = parse(outside);
  const valid = outsideCount !== null && !counts.includes(null);
  const attributed =
    counts.reduce<number>((sum, count) => sum + (count ?? 0), 0) +
    (outsideCount ?? 0);
  const remainder = totalCount === null ? null : totalCount - attributed;

  const problem =
    kind === "EXCLUSION"
      ? null
      : totalCount === null
        ? "Indiquez le nombre de logements du bâtiment."
        : kind === "TOTAL"
          ? null
          : !valid
            ? "Les nombres de logements doivent être des entiers positifs."
            : attributed === 0
              ? "Attribuez au moins un logement."
              : remainder! < 0
                ? `Il y a ${housingLabel(-remainder!)} de trop.`
                : null;

  const blocked = problem !== null || reason.trim() === "" || saving;

  const setRow = (id: string, value: string) =>
    setRows((list) =>
      list.map((row) => (row.id === id ? { ...row, value } : row))
    );

  const save = async (goNext: boolean) => {
    setSaving(true);
    try {
      const distribution = kind === "DISTRIBUTION";
      onSaved(
        await saveHousingCorrection(group.id, {
          expectedId: current?.id ?? null,
          kind,
          total: kind === "EXCLUSION" ? null : totalCount,
          outside: distribution ? (outsideCount ?? 0) : 0,
          parts: distribution
            ? rows
                .map((row, index) => ({
                  territoryId: row.id,
                  housingCount: counts[index] ?? 0,
                }))
                .filter((part) => part.housingCount > 0)
            : [],
          reason: reason.trim(),
          origin: hypothesis?.origin ?? null,
        }),
        goNext
      );
      toast.success("Correction enregistrée");
    } catch (e) {
      toast.error((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(false);
      }}
    >
      <RadioGroup
        aria-label="Type de correction"
        value={kind}
        onValueChange={(value) => setKind(value as HousingCorrectionKind)}
      >
        {KINDS.map(({ value, label }) => (
          <div key={value} className="flex items-center gap-2">
            <RadioGroupItem id={`kind-${value}`} value={value} />
            <Label htmlFor={`kind-${value}`}>{label}</Label>
          </div>
        ))}
      </RadioGroup>

      {kind !== "EXCLUSION" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="housing-total">Logements du bâtiment</Label>
          <Input
            id="housing-total"
            type="number"
            min={0}
            value={total}
            onChange={(e) => setTotal(e.target.value)}
            className="w-32"
          />
        </div>
      )}

      {kind === "DISTRIBUTION" && (
        <fieldset className="min-w-0 space-y-2">
          <legend className="mb-2 text-sm font-medium">
            Logements par territoire
          </legend>
          {[
            ...rows.map((row) => ({
              ...row,
              onChange: (value: string) => setRow(row.id, value),
            })),
            {
              id: "outside",
              name: "Hors de tout territoire",
              value: outside,
              onChange: setOutside,
            },
          ].map(({ id, name, value, onChange }) => (
            <div key={id} className="flex items-center gap-2">
              <Label
                htmlFor={`part-${id}`}
                className="min-w-0 flex-1 break-words sm:w-40 sm:flex-none"
              >
                {name}
              </Label>
              <Input
                id={`part-${id}`}
                type="number"
                min={0}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="w-20 sm:w-24"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!valid || remainder === null || remainder <= 0}
                aria-label={`Attribuer le reste : ${name}`}
                onClick={() =>
                  onChange(String((parse(value) ?? 0) + (remainder ?? 0)))
                }
              >
                Le reste
              </Button>
            </div>
          ))}
          {others.length > 0 && (
            <NativeSelect
              aria-label="Ajouter un autre territoire"
              className="max-w-xs"
              value=""
              onChange={(e) => {
                const added = others.find(({ id }) => id === e.target.value);
                if (added)
                  setRows((list) => [
                    ...list,
                    { id: added.id, name: added.name, value: "" },
                  ]);
              }}
            >
              <option value="">Ajouter un autre territoire...</option>
              {others.map(({ id, name, city }) => (
                <option key={id} value={id}>
                  {name} ({String(city)})
                </option>
              ))}
            </NativeSelect>
          )}
          {remainder !== null && remainder >= 0 && valid && (
            <Notice
              tone={remainder > 0 ? "warning" : "success"}
              aria-live="polite"
            >
              <p>
                Attribués : {attributed.toLocaleString("fr-FR")} sur{" "}
                {housingLabel(totalCount!)}
              </p>
              <p className="font-medium">
                Reste à attribuer : {housingLabel(remainder)}
              </p>
              {remainder > 0 && attributed > 0 && (
                <p>
                  Une répartition partielle peut être enregistrée : le reste
                  demeure à répartir.
                </p>
              )}
            </Notice>
          )}
        </fieldset>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="housing-reason">Motif</Label>
        <Textarea
          id="housing-reason"
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ex. : comptage des boîtes aux lettres sur place"
        />
      </div>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={blocked}>
          {saving ? "Enregistrement..." : "Enregistrer la correction"}
        </Button>
        {hasNext && (
          <Button
            type="button"
            variant="outline"
            disabled={blocked}
            onClick={() => save(true)}
          >
            Enregistrer et passer au suivant
          </Button>
        )}
      </div>
    </form>
  );
}

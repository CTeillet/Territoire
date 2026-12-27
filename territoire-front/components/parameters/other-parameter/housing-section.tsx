"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchHousingSettings, saveHousingSettings } from "@/lib/housing-api";
import { HousingSettings } from "@/models/housing";

// Mêmes bornes que le back (cf. HousingSettingsDto)
const COVERAGE = { min: 50, max: 100 };
const NEARBY = { min: 0, max: 500 };
const PERCENT = { min: 1, max: 1000 };
const TARGET = { min: 1, max: 10000 };

const LIMITS = {
  verySmallPercent: "Très petit : moins de (%)",
  smallPercent: "Petit : moins de (%)",
  largePercent: "Grand : plus de (%)",
  veryLargePercent: "Très grand : plus de (%)",
};
type Limit = keyof typeof LIMITS;
const LIMIT_KEYS = Object.keys(LIMITS) as Limit[];

const parse = (value: string, { min, max }: { min: number; max: number }) => {
  const number = Number(value);
  return value.trim() !== "" &&
    Number.isInteger(number) &&
    number >= min &&
    number <= max
    ? number
    : null;
};

/** Estimation des logements : affichage, seuil de couverture, distance de détection, catégories et objectif du bilan. */
export function HousingSection() {
  const [saved, setSaved] = useState<HousingSettings | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [coverage, setCoverage] = useState("");
  const [nearby, setNearby] = useState("");
  const [limits, setLimits] = useState<Record<Limit, string>>({
    verySmallPercent: "",
    smallPercent: "",
    largePercent: "",
    veryLargePercent: "",
  });
  const [target, setTarget] = useState("");
  const [saving, setSaving] = useState(false);

  const apply = (settings: HousingSettings) => {
    setSaved(settings);
    setEnabled(settings.enabled);
    setCoverage(String(settings.coveragePercent));
    setNearby(String(settings.nearbyMeters));
    setLimits({
      verySmallPercent: String(settings.verySmallPercent),
      smallPercent: String(settings.smallPercent),
      largePercent: String(settings.largePercent),
      veryLargePercent: String(settings.veryLargePercent),
    });
    setTarget(settings.target === null ? "" : String(settings.target));
  };

  useEffect(() => {
    let cancelled = false;
    fetchHousingSettings()
      .then((settings) => {
        if (!cancelled) apply(settings);
      })
      .catch((e: Error) => {
        if (!cancelled) toast.error(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const coveragePercent = parse(coverage, COVERAGE);
  const nearbyMeters = parse(nearby, NEARBY);
  const invalid = coveragePercent === null || nearbyMeters === null;
  const [verySmallPercent, smallPercent, largePercent, veryLargePercent] =
    LIMIT_KEYS.map((key) => parse(limits[key], PERCENT));
  const invalidLimits =
    verySmallPercent === null ||
    smallPercent === null ||
    largePercent === null ||
    veryLargePercent === null ||
    verySmallPercent >= smallPercent ||
    smallPercent > 100 ||
    largePercent < 100 ||
    largePercent >= veryLargePercent;
  const targetCount = target.trim() === "" ? null : parse(target, TARGET);
  const invalidTarget = target.trim() !== "" && targetCount === null;
  const unsaved =
    saved !== null &&
    (enabled !== saved.enabled ||
      coveragePercent !== saved.coveragePercent ||
      nearbyMeters !== saved.nearbyMeters ||
      verySmallPercent !== saved.verySmallPercent ||
      smallPercent !== saved.smallPercent ||
      largePercent !== saved.largePercent ||
      veryLargePercent !== saved.veryLargePercent ||
      targetCount !== saved.target);

  const onSave = async () => {
    if (invalid || invalidLimits || invalidTarget) return;
    setSaving(true);
    try {
      apply(
        await saveHousingSettings({
          enabled,
          coveragePercent,
          nearbyMeters,
          verySmallPercent,
          smallPercent,
          largePercent,
          veryLargePercent,
          target: targetCount,
        })
      );
      toast.success("Réglages des logements enregistrés");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Un bâtiment est compté dans un territoire s&apos;il ne touche que lui et
        s&apos;y trouve au moins à hauteur du seuil. Hors de tout territoire, il
        est signalé jusqu&apos;à la distance de détection. Les villes marquées «
        Zone d&apos;activités » (onglet Villes) ne sont pas concernées.
      </p>
      <div className="flex items-center gap-2">
        <Checkbox
          id="housing-enabled"
          checked={enabled}
          onCheckedChange={(checked) => setEnabled(checked === true)}
          disabled={saved === null}
        />
        <Label htmlFor="housing-enabled">Afficher l&apos;estimation</Label>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:gap-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor="housing-coverage">Seuil de couverture (%)</Label>
          <Input
            id="housing-coverage"
            type="number"
            {...COVERAGE}
            value={coverage}
            onChange={(e) => setCoverage(e.target.value)}
            className="w-40"
            disabled={saved === null}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="housing-nearby">Distance de détection (m)</Label>
          <Input
            id="housing-nearby"
            type="number"
            {...NEARBY}
            value={nearby}
            onChange={(e) => setNearby(e.target.value)}
            className="w-40"
            disabled={saved === null}
          />
        </div>
      </div>
      {invalid && saved !== null && (
        <p role="alert" className="text-sm text-destructive">
          Le seuil va de {COVERAGE.min} à {COVERAGE.max} %, la distance de{" "}
          {NEARBY.min} à {NEARBY.max} m, en nombres entiers.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Le bilan classe les territoires selon leur taille, en part de la médiane
        de leur commune ou d&apos;un objectif.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {LIMIT_KEYS.map((key) => (
          <div key={key} className="flex flex-col justify-end gap-2">
            <Label htmlFor={`housing-${key}`}>{LIMITS[key]}</Label>
            <Input
              id={`housing-${key}`}
              type="number"
              {...PERCENT}
              value={limits[key]}
              onChange={(e) =>
                setLimits((current) => ({ ...current, [key]: e.target.value }))
              }
              disabled={saved === null}
            />
          </div>
        ))}
      </div>
      {invalidLimits && saved !== null && (
        <p role="alert" className="text-sm text-destructive">
          Les seuils doivent être croissants : les deux premiers jusqu&apos;à
          100 %, les deux autres à partir de 100 %.
        </p>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="housing-target">
          Objectif de logements par territoire (facultatif)
        </Label>
        <Input
          id="housing-target"
          type="number"
          {...TARGET}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className="w-40"
          disabled={saved === null}
        />
      </div>
      {invalidTarget && (
        <p role="alert" className="text-sm text-destructive">
          L&apos;objectif va de {TARGET.min} à{" "}
          {TARGET.max.toLocaleString("fr-FR")} logements.
        </p>
      )}
      <div>
        <Button
          onClick={onSave}
          disabled={
            invalid || invalidLimits || invalidTarget || !unsaved || saving
          }
        >
          {saving ? "Enregistrement..." : "Enregistrer"}
        </Button>
      </div>
    </div>
  );
}

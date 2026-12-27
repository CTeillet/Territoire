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

const parse = (value: string, { min, max }: { min: number; max: number }) => {
  const number = Number(value);
  return value.trim() !== "" &&
    Number.isInteger(number) &&
    number >= min &&
    number <= max
    ? number
    : null;
};

/** Estimation des logements : affichage, seuil de couverture et distance de détection. */
export function HousingSection() {
  const [saved, setSaved] = useState<HousingSettings | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [coverage, setCoverage] = useState("");
  const [nearby, setNearby] = useState("");
  const [saving, setSaving] = useState(false);

  const apply = (settings: HousingSettings) => {
    setSaved(settings);
    setEnabled(settings.enabled);
    setCoverage(String(settings.coveragePercent));
    setNearby(String(settings.nearbyMeters));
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
  const unsaved =
    saved !== null &&
    (enabled !== saved.enabled ||
      coveragePercent !== saved.coveragePercent ||
      nearbyMeters !== saved.nearbyMeters);

  const onSave = async () => {
    if (coveragePercent === null || nearbyMeters === null) return;
    setSaving(true);
    try {
      apply(
        await saveHousingSettings({ enabled, coveragePercent, nearbyMeters })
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
      <div>
        <Button onClick={onSave} disabled={invalid || !unsaved || saving}>
          {saving ? "Enregistrement..." : "Enregistrer"}
        </Button>
      </div>
    </div>
  );
}

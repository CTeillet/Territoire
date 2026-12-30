"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  fetchReminderSettings,
  saveReminderSettings,
} from "@/lib/reminder-settings-api";

const MIN_DAYS = 1;
const MAX_DAYS = 90;

/** Nombre de jours saisi, ou null s'il n'est pas un entier entre 1 et 90 (mêmes bornes que le back). */
const parseDays = (value: string): number | null => {
  const days = Number(value);
  return Number.isInteger(days) && days >= MIN_DAYS && days <= MAX_DAYS
    ? days
    : null;
};

/** Délai après lequel une personne qui n'a pas donné de nouvelles peut être relancée à nouveau. */
export function ReminderDelaySection() {
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const apply = (delayDays: number) => {
    setSaved(delayDays);
    setValue(String(delayDays));
  };

  useEffect(() => {
    let cancelled = false;
    fetchReminderSettings()
      .then(({ delayDays }) => {
        if (!cancelled) apply(delayDays);
      })
      .catch((e: Error) => {
        if (!cancelled) toast.error(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const days = parseDays(value);

  const onSave = async () => {
    if (days === null) return;
    setSaving(true);
    try {
      apply((await saveReminderSettings({ delayDays: days })).delayDays);
      toast.success("Délai enregistré");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Sans nouvelles après ce délai, une personne déjà rappelée peut
        l&apos;être à nouveau pour ses territoires toujours en retard.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="reminder-delay">Délai (jours)</Label>
        <Input
          id="reminder-delay"
          type="number"
          min={MIN_DAYS}
          max={MAX_DAYS}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-40"
          disabled={saved === null}
        />
      </div>
      {days === null && saved !== null && (
        <p role="alert" className="text-sm text-destructive">
          Le délai doit être un nombre entier de jours entre {MIN_DAYS} et{" "}
          {MAX_DAYS}.
        </p>
      )}
      <div>
        <Button
          onClick={onSave}
          disabled={days === null || days === saved || saving}
        >
          {saving ? "Enregistrement..." : "Enregistrer"}
        </Button>
      </div>
    </div>
  );
}

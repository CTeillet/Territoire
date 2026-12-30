import { useEffect, useState } from "react";
import {
  DEFAULT_REMINDER_SETTINGS,
  ReminderSettings,
} from "@/models/reminder-settings";
import { fetchReminderSettings } from "@/lib/reminder-settings-api";

/** Réglages des relances ; valeur par défaut le temps du chargement ou si l'appel échoue. */
export function useReminderSettings(): ReminderSettings {
  const [settings, setSettings] = useState(DEFAULT_REMINDER_SETTINGS);

  useEffect(() => {
    let cancelled = false;
    fetchReminderSettings()
      .then((loaded) => {
        if (!cancelled) setSettings(loaded);
      })
      .catch(() => {
        // La valeur par défaut reste utilisée
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return settings;
}

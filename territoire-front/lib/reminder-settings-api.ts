import { ReminderSettings } from "@/models/reminder-settings";
import { apiRequest as request } from "@/utils/api-request";

export const fetchReminderSettings = () =>
  request<ReminderSettings>(
    "/api/settings/relances",
    {},
    "Impossible de charger le délai avant une nouvelle relance"
  );

export const saveReminderSettings = (settings: ReminderSettings) =>
  request<ReminderSettings>(
    "/api/settings/relances",
    { method: "PUT", body: JSON.stringify(settings) },
    "Impossible d'enregistrer le délai avant une nouvelle relance"
  );

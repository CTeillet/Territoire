/** Réglages des relances des territoires en retard (cf. ReminderSettingsDto). */
export interface ReminderSettings {
  /** Jours après une relance restée sans suite avant de pouvoir en refaire une. */
  delayDays: number;
}

/** Valeur du back tant que le délai n'a pas été réglé. */
export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  delayDays: 14,
};

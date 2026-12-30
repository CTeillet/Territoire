-- Relances : délai (en jours) après lequel une personne sans nouvelles peut être relancée à nouveau pour un territoire
-- toujours en retard. Null = 14 jours. Colonne ajoutée vide : aucune donnée n'est modifiée.
ALTER TABLE public.setting ADD COLUMN IF NOT EXISTS reminder_delay_days integer;

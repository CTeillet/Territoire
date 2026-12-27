-- Téléchargement des sources de logements par TMS : l'IGN et Enedis n'annoncent pas la taille de leur réponse, elle est
-- donc inconnue jusqu'à la fin. Aucune ligne n'est modifiée.
ALTER TABLE public.housing_upload ALTER COLUMN file_size DROP NOT NULL;

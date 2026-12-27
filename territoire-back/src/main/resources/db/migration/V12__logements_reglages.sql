-- Estimation des logements, lot 2 : réglages du calcul et villes de zones d'activités. Colonnes ajoutées seulement.
--
-- setting : null = valeur par défaut (estimation affichée, 95 %, 25 m).
-- city.business : les territoires de la ville (« Commerces ») sont des zones d'activités, hors de l'estimation. À cocher
-- dans Paramètres > Villes ; aucune ville n'est modifiée ici.
ALTER TABLE public.setting ADD COLUMN IF NOT EXISTS housing_enabled boolean;
ALTER TABLE public.setting ADD COLUMN IF NOT EXISTS housing_coverage_percent integer;
ALTER TABLE public.setting ADD COLUMN IF NOT EXISTS housing_nearby_meters integer;
ALTER TABLE public.city ADD COLUMN IF NOT EXISTS business boolean DEFAULT false NOT NULL;

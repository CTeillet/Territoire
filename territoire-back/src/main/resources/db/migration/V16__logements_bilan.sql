-- Bilan des logements, lot 6c : seuils des catégories d'équilibre et objectif de taille. Colonnes ajoutées seulement.
--
-- Seuils en % de la référence ; null = valeur par défaut (50, 80, 120, 150).
-- housing_target : logements voulus par territoire ; null = aucun objectif.
ALTER TABLE public.setting ADD COLUMN IF NOT EXISTS housing_very_small_percent integer;
ALTER TABLE public.setting ADD COLUMN IF NOT EXISTS housing_small_percent integer;
ALTER TABLE public.setting ADD COLUMN IF NOT EXISTS housing_large_percent integer;
ALTER TABLE public.setting ADD COLUMN IF NOT EXISTS housing_very_large_percent integer;
ALTER TABLE public.setting ADD COLUMN IF NOT EXISTS housing_target integer;

-- Hauteur des constructions de la BDNB, pour une future vue en relief. Deux colonnes facultatives : aucune donnée
-- existante n'est modifiée. Les hauteurs arrivent en rechargeant la BDNB ; en attendant, elles sont inconnues.
-- L'index sert aux tuiles de la carte des bâtiments, qui cherchent les constructions par leur position.

ALTER TABLE public.housing_construction
    -- En mètres ; null = inconnue
    ADD COLUMN IF NOT EXISTS height double precision,
    -- Hauteur inventée par la BDNB faute de mesure ; null = import antérieur, on n'en sait rien
    ADD COLUMN IF NOT EXISTS fictive_height boolean;

CREATE INDEX IF NOT EXISTS idx_housing_construction_geom ON public.housing_construction USING gist (geom);

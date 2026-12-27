-- Estimation des logements, lot 3 : corrections manuelles. Nouvelles tables seulement.
--
-- Une correction ne dépend d'aucun import : pas de clé étrangère vers housing_import ni vers territory, un nouvel import,
-- une purge ou la suppression d'un territoire ne peut donc pas l'effacer. Elle n'est jamais modifiée : la remplacer ou la
-- retirer remplit ended_at, et l'historique reste.
--
-- Elle garde l'état du bâtiment au moment de la décision (total, emprise, adresses, territoires touchés), pour signaler
-- ce qui a changé depuis et retrouver le bâtiment si son identifiant disparaît de la source.

CREATE TABLE IF NOT EXISTS public.housing_correction (
    id uuid NOT NULL,
    group_id character varying(64) NOT NULL,
    -- TOTAL (nombre corrigé, attribution automatique), DISTRIBUTION (parts ci-dessous) ou EXCLUSION
    kind character varying(16) NOT NULL,
    -- null : le total de la source a été gardé
    corrected_total integer,
    -- Logements établis hors de tout territoire (DISTRIBUTION)
    outside_count integer NOT NULL,
    reason text NOT NULL,
    -- MANUAL, ou la proposition acceptée telle quelle
    origin character varying(32) NOT NULL,
    author character varying(255) NOT NULL,
    created_at timestamp(6) with time zone NOT NULL,
    ended_at timestamp(6) with time zone,
    ended_by character varying(255),
    -- REPLACED, WITHDRAWN ou MOVED (rattachée à un autre bâtiment)
    end_reason character varying(16),
    -- Correction reprise d'un bâtiment disparu de la source
    moved_from uuid,
    source character varying(32) NOT NULL,
    vintage character varying(64) NOT NULL,
    -- Total de la source au moment de la décision ; null = inconnu
    source_total integer,
    ban_keys text[] NOT NULL,
    label text,
    geom public.geometry(MultiPolygon,2154) NOT NULL,
    CONSTRAINT housing_correction_pkey PRIMARY KEY (id),
    CONSTRAINT fk_housing_correction_moved_from FOREIGN KEY (moved_from) REFERENCES public.housing_correction(id),
    CONSTRAINT housing_correction_kind_check CHECK (kind IN ('TOTAL', 'DISTRIBUTION', 'EXCLUSION')),
    CONSTRAINT housing_correction_count_check CHECK (corrected_total >= 0 AND outside_count >= 0),
    CONSTRAINT housing_correction_end_check CHECK ((ended_at IS NULL) = (end_reason IS NULL))
);

-- Une seule correction en vigueur par bâtiment, garantie par la base
CREATE UNIQUE INDEX IF NOT EXISTS uk_housing_correction_active ON public.housing_correction (group_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_housing_correction_group_id ON public.housing_correction (group_id, created_at DESC);

-- Nom gardé : la part reste lisible si le territoire disparaît
CREATE TABLE IF NOT EXISTS public.housing_correction_part (
    correction_id uuid NOT NULL,
    territory_id uuid NOT NULL,
    territory_name character varying(255) NOT NULL,
    housing_count integer NOT NULL,
    CONSTRAINT housing_correction_part_pkey PRIMARY KEY (correction_id, territory_id),
    CONSTRAINT fk_housing_correction_part_correction FOREIGN KEY (correction_id) REFERENCES public.housing_correction(id) ON DELETE CASCADE,
    CONSTRAINT housing_correction_part_count_check CHECK (housing_count > 0)
);

-- Territoires touchés au moment de la décision, et part du bâtiment dans chacun (0 à 1)
CREATE TABLE IF NOT EXISTS public.housing_correction_coverage (
    correction_id uuid NOT NULL,
    territory_id uuid NOT NULL,
    coverage double precision NOT NULL,
    CONSTRAINT housing_correction_coverage_pkey PRIMARY KEY (correction_id, territory_id),
    CONSTRAINT fk_housing_correction_coverage_correction FOREIGN KEY (correction_id) REFERENCES public.housing_correction(id) ON DELETE CASCADE
);

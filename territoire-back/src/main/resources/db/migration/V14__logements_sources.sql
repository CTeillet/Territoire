-- Estimation des logements, lot 5 : ce qui permet de répartir un bâtiment entre plusieurs territoires. Nouvelles tables
-- seulement. Les constructions viennent de la BDNB, à recharger une fois ; les observations, de l'IGN, de l'Arcep et
-- d'Enedis, chacune dans son propre import.

-- Un groupe de bâtiments compte une ou plusieurs constructions
CREATE TABLE IF NOT EXISTS public.housing_construction (
    import_id uuid NOT NULL,
    construction_id character varying(64) NOT NULL,
    group_id character varying(64) NOT NULL,
    fictive_geometry boolean NOT NULL,
    geom public.geometry(MultiPolygon,2154) NOT NULL,
    CONSTRAINT housing_construction_pkey PRIMARY KEY (import_id, construction_id),
    CONSTRAINT fk_housing_construction_group FOREIGN KEY (import_id, group_id)
        REFERENCES public.housing_group(import_id, group_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_housing_construction_group_id ON public.housing_construction (import_id, group_id);

-- Objets de la BD TOPO correspondant à une construction
CREATE TABLE IF NOT EXISTS public.housing_construction_ign (
    import_id uuid NOT NULL,
    construction_id character varying(64) NOT NULL,
    cleabs character varying(64) NOT NULL,
    -- L'objet correspond aussi à un autre groupe, chargé ou non : ses logements ne sont pas tous de ce bâtiment
    shared boolean NOT NULL,
    CONSTRAINT housing_construction_ign_pkey PRIMARY KEY (import_id, construction_id, cleabs),
    CONSTRAINT fk_housing_construction_ign_construction FOREIGN KEY (import_id, construction_id)
        REFERENCES public.housing_construction(import_id, construction_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.housing_construction_address (
    import_id uuid NOT NULL,
    construction_id character varying(64) NOT NULL,
    ban_key character varying(64) NOT NULL,
    CONSTRAINT housing_construction_address_pkey PRIMARY KEY (import_id, construction_id, ban_key),
    CONSTRAINT fk_housing_construction_address_construction FOREIGN KEY (import_id, construction_id)
        REFERENCES public.housing_construction(import_id, construction_id) ON DELETE CASCADE
);

-- Libellé simplifié (casse, accents, abréviations), pour les sources sans clé d'adresse
CREATE TABLE IF NOT EXISTS public.housing_address_match (
    import_id uuid NOT NULL,
    ban_key character varying(64) NOT NULL,
    insee_code character varying(5) NOT NULL,
    match_label text NOT NULL,
    CONSTRAINT housing_address_match_pkey PRIMARY KEY (import_id, ban_key),
    CONSTRAINT fk_housing_address_match_address FOREIGN KEY (import_id, ban_key)
        REFERENCES public.housing_address(import_id, ban_key) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_housing_address_match_label ON public.housing_address_match (import_id, insee_code, match_label);

-- Nombre donné par une source : logements d'un objet IGN, locaux d'un immeuble (Arcep) ou compteurs résidentiels d'une
-- adresse (Enedis). Ces nombres ne s'ajoutent jamais au total d'un bâtiment.
CREATE TABLE IF NOT EXISTS public.housing_observation (
    import_id uuid NOT NULL,
    source_key character varying(255) NOT NULL,
    -- Année, vide si la source n'en a qu'une version
    period character varying(4) NOT NULL,
    insee_code character varying(5),
    ban_key character varying(64),
    label text,
    match_label text,
    -- null = inconnu, distinct de zéro
    housing_count integer,
    -- Qualité du rapprochement avec les fichiers fonciers (IGN)
    quality character varying(32),
    CONSTRAINT housing_observation_pkey PRIMARY KEY (import_id, source_key, period),
    CONSTRAINT fk_housing_observation_import FOREIGN KEY (import_id) REFERENCES public.housing_import(id) ON DELETE CASCADE,
    CONSTRAINT housing_observation_count_check CHECK (housing_count >= 0)
);

CREATE INDEX IF NOT EXISTS idx_housing_observation_ban_key ON public.housing_observation (import_id, ban_key);
CREATE INDEX IF NOT EXISTS idx_housing_observation_match_label ON public.housing_observation (import_id, insee_code, match_label);

-- Estimation des logements, lot 1 : données de référence des bâtiments (BDNB), chargées par la commande « logements »
-- (README > Estimation des logements). Nouvelles tables et un index : aucune donnée existante n'est modifiée.
--
-- Chaque fichier chargé est un import immuable. Une version (housing_snapshot) assemble un import par source ; une seule
-- est active. Ajouter une source (IGN, Arcep, Enedis, SIRENE...) crée ses propres tables rattachées à housing_import,
-- sans toucher à celles-ci.
--
-- Géométries en Lambert-93 (EPSG:2154), projection de la source : les surfaces se calculent en mètres sans déformer les
-- bâtiments. L'affichage les convertit en 4326.

CREATE TABLE IF NOT EXISTS public.housing_import (
    id uuid NOT NULL,
    source character varying(32) NOT NULL,
    vintage character varying(64) NOT NULL,
    -- Codes INSEE des communes chargées, triés et séparés par des virgules
    perimeter text NOT NULL,
    file_name character varying(255) NOT NULL,
    sha256 character(64) NOT NULL,
    -- Version du lecteur : à augmenter quand il lit plus de données, pour pouvoir recharger le même fichier
    reader_version integer NOT NULL,
    licence character varying(255) NOT NULL,
    source_url text NOT NULL,
    loaded_at timestamp(6) with time zone NOT NULL,
    group_count integer NOT NULL,
    housing_count bigint NOT NULL,
    address_count integer NOT NULL,
    reject_count integer NOT NULL,
    CONSTRAINT housing_import_pkey PRIMARY KEY (id),
    CONSTRAINT uk_housing_import_file UNIQUE (source, vintage, perimeter, sha256, reader_version)
);

CREATE TABLE IF NOT EXISTS public.housing_snapshot (
    id uuid NOT NULL,
    -- Version remplacée à l'activation, réactivée par un retour arrière
    previous_id uuid,
    created_at timestamp(6) with time zone NOT NULL,
    activated_at timestamp(6) with time zone NOT NULL,
    active boolean NOT NULL,
    CONSTRAINT housing_snapshot_pkey PRIMARY KEY (id),
    CONSTRAINT fk_housing_snapshot_previous FOREIGN KEY (previous_id) REFERENCES public.housing_snapshot(id) ON DELETE SET NULL
);

-- Une seule version active, garantie par la base
CREATE UNIQUE INDEX IF NOT EXISTS uk_housing_snapshot_active ON public.housing_snapshot (active) WHERE active;

CREATE TABLE IF NOT EXISTS public.housing_snapshot_import (
    snapshot_id uuid NOT NULL,
    source character varying(32) NOT NULL,
    import_id uuid NOT NULL,
    CONSTRAINT housing_snapshot_import_pkey PRIMARY KEY (snapshot_id, source),
    CONSTRAINT fk_housing_snapshot_import_snapshot FOREIGN KEY (snapshot_id) REFERENCES public.housing_snapshot(id) ON DELETE CASCADE,
    CONSTRAINT fk_housing_snapshot_import_import FOREIGN KEY (import_id) REFERENCES public.housing_import(id)
);

CREATE INDEX IF NOT EXISTS idx_housing_snapshot_import_import_id ON public.housing_snapshot_import (import_id);

-- Groupe de bâtiments BDNB. Nombre de logements inconnu (null) et zéro sont distincts ; has_land_record distingue en plus
-- la fiche foncière absente de la fiche sans valeur.
CREATE TABLE IF NOT EXISTS public.housing_group (
    import_id uuid NOT NULL,
    group_id character varying(64) NOT NULL,
    insee_code character varying(5) NOT NULL,
    housing_count integer,
    has_land_record boolean NOT NULL,
    land_usage character varying(255),
    main_usage character varying(255),
    fictive_geometry boolean NOT NULL,
    valid_geometry boolean NOT NULL,
    geom public.geometry(MultiPolygon,2154) NOT NULL,
    CONSTRAINT housing_group_pkey PRIMARY KEY (import_id, group_id),
    CONSTRAINT fk_housing_group_import FOREIGN KEY (import_id) REFERENCES public.housing_import(id) ON DELETE CASCADE,
    CONSTRAINT housing_group_count_check CHECK (housing_count >= 0),
    CONSTRAINT housing_group_record_check CHECK (has_land_record OR housing_count IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_housing_group_geom ON public.housing_group USING gist (geom);

CREATE TABLE IF NOT EXISTS public.housing_address (
    import_id uuid NOT NULL,
    ban_key character varying(64) NOT NULL,
    insee_code character varying(5),
    label text,
    geom public.geometry(Point,2154),
    CONSTRAINT housing_address_pkey PRIMARY KEY (import_id, ban_key),
    CONSTRAINT fk_housing_address_import FOREIGN KEY (import_id) REFERENCES public.housing_import(id) ON DELETE CASCADE
);

-- Un groupe a plusieurs adresses et une adresse peut desservir plusieurs groupes. Pas de clé étrangère vers l'adresse :
-- un lien dont l'adresse manque dans la source est gardé.
CREATE TABLE IF NOT EXISTS public.housing_group_address (
    import_id uuid NOT NULL,
    group_id character varying(64) NOT NULL,
    ban_key character varying(64) NOT NULL,
    origin text,
    reliability character varying(32),
    CONSTRAINT housing_group_address_pkey PRIMARY KEY (import_id, group_id, ban_key),
    CONSTRAINT fk_housing_group_address_group FOREIGN KEY (import_id, group_id)
        REFERENCES public.housing_group(import_id, group_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_housing_group_address_ban_key ON public.housing_group_address (import_id, ban_key);

-- Lignes de la source mises de côté, avec leur motif
CREATE TABLE IF NOT EXISTS public.housing_import_reject (
    import_id uuid NOT NULL,
    position integer NOT NULL,
    file_name character varying(255) NOT NULL,
    line_number bigint NOT NULL,
    record_key character varying(255),
    reason text NOT NULL,
    CONSTRAINT housing_import_reject_pkey PRIMARY KEY (import_id, position),
    CONSTRAINT fk_housing_import_reject_import FOREIGN KEY (import_id) REFERENCES public.housing_import(id) ON DELETE CASCADE
);

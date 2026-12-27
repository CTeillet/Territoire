-- Import des logements depuis l'interface : suivi du fichier envoyé puis chargé. Une nouvelle table seulement.
--
-- Le fichier reste sur le disque du serveur jusqu'à son chargement ; seul son suivi est en base. import_id n'est pas une
-- clé étrangère : la suppression d'un ancien import ne touche pas ce suivi.
CREATE TABLE IF NOT EXISTS public.housing_upload (
    id uuid NOT NULL,
    source character varying(32) NOT NULL,
    file_name character varying(255) NOT NULL,
    file_size bigint NOT NULL,
    -- RECEIVING, LOADING, LOADED, FAILED ou INTERRUPTED
    status character varying(16) NOT NULL,
    vintage character varying(64),
    -- Codes INSEE demandés, séparés par des virgules
    perimeter text,
    import_id uuid,
    -- Motif d'un échec, ou précision sur le résultat
    message text,
    author character varying(255) NOT NULL,
    created_at timestamp(6) with time zone NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT housing_upload_pkey PRIMARY KEY (id),
    CONSTRAINT housing_upload_size_check CHECK (file_size > 0)
);

-- Un seul envoi à la fois, garanti par la base
CREATE UNIQUE INDEX IF NOT EXISTS uk_housing_upload_open ON public.housing_upload ((true)) WHERE status <> 'LOADED';

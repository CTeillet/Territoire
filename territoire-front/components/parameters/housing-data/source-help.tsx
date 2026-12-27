import { ReactNode } from "react";
import { textLink } from "@/components/shared/tones";
import { HousingSourceCode } from "@/models/housing";

const link = (href: string, label: string) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={textLink}>
    {label}
  </a>
);

/** Fichiers acceptés par le sélecteur ; le serveur vérifie le contenu. */
export const SOURCE_ACCEPT: Record<HousingSourceCode, string> = {
  BDNB: ".zip",
  ARCEP: ".gz",
  ENEDIS: ".json",
  IGN: ".json",
};

export const VINTAGE_EXAMPLE: Record<HousingSourceCode, string> = {
  BDNB: "2026-02.b",
  ARCEP: "2026-T3",
  ENEDIS: "2025",
  IGN: "2026-12",
};

/**
 * Où trouver le fichier d'une source.
 *
 * @param communes codes INSEE de la BDNB active, pour ne demander que le nécessaire
 */
export function SourceHelp({
  source,
  communes,
}: {
  source: HousingSourceCode;
  communes: string[];
}) {
  const departments = [
    ...new Set(
      communes.map((code) => code.slice(0, code.startsWith("97") ? 3 : 2))
    ),
  ];
  const help: Record<HousingSourceCode, ReactNode> = {
    BDNB: (
      <>
        Sur {link("https://www.bdnb.io/download/", "bdnb.io")}, prenez
        l&apos;archive de votre département au format CSV (.zip, plusieurs
        centaines de Mo). Envoyez-la telle quelle, sans l&apos;ouvrir.
      </>
    ),
    ARCEP: (
      <>
        Fichier des immeubles du département (.csv.gz), mis à jour chaque
        trimestre :{" "}
        {departments.map((code, index) => (
          <span key={code}>
            {index > 0 && ", "}
            {link(
              `https://data.arcep.fr/fixe/maconnexioninternet/base_imb/last/departement/base_imb_${code}.csv.gz`,
              `département ${code}`
            )}
          </span>
        ))}
        . Envoyez-le tel quel.
      </>
    ),
    ENEDIS: (
      <>
        Ouvrez{" "}
        {link(
          `https://opendata.enedis.fr/data-fair/api/v1/datasets/consommation-annuelle-residentielle-par-adresse/lines?code_commune_in=${communes.join(",")}&size=10000&select=annee,adresse,nombre_de_logements,code_commune`,
          "la réponse d'Enedis pour vos communes"
        )}{" "}
        et enregistrez la page (Ctrl + S) au format .json. Au-delà de 10 000
        adresses, le fichier est incomplet et sera refusé.
      </>
    ),
    IGN: (
      <>
        L&apos;IGN répond par pages, à réunir dans un seul fichier .json : la
        commande est dans le README du projet, « Estimation des logements ».
      </>
    ),
  };
  return <p className="text-sm text-muted-foreground">{help[source]}</p>;
}

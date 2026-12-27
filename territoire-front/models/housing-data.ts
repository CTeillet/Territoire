import { HousingSourceCode } from "@/models/housing";

/** Import des données de logements (cf. HousingDataController). */

export type HousingUploadStatus =
  "RECEIVING" | "LOADING" | "LOADED" | "FAILED" | "INTERRUPTED";

/** Envoi en cours, ou le dernier terminé (cf. HousingUploadDto). */
export interface HousingUpload {
  id: string;
  source: HousingSourceCode;
  fileName: string;
  fileSize: number;
  /** Octets reçus : l'envoi reprend là. */
  received: number;
  status: HousingUploadStatus;
  vintage: string | null;
  communes: string[];
  importId: string | null;
  message: string | null;
  author: string;
  createdAt: string;
  updatedAt: string;
}

export interface HousingImport {
  id: string;
  source: HousingSourceCode;
  name: string;
  vintage: string;
  communes: string[];
  fileName: string;
  loadedAt: string;
  /** Bâtiments pour la BDNB, lignes pour les autres sources. */
  records: number;
  rejects: number;
  active: boolean;
  /** Dans la version qu'un retour en arrière remettrait. */
  previous: boolean;
}

export interface HousingData {
  upload: HousingUpload | null;
  /** Du plus récent au plus ancien. */
  imports: HousingImport[];
  canRollback: boolean;
}

export interface HousingCommune {
  code: string;
  name: string | null;
  buildings: number;
  selected: boolean;
}

export interface HousingImportCounts {
  records: number;
  housing: number;
  unknown: number;
}

/** Ce que changerait un import (cf. HousingImportReviewDto). */
export interface HousingImportReview {
  item: HousingImport;
  /** Import actif de la même source ; null s'il n'y en a pas d'autre. */
  current: HousingImport | null;
  communes: {
    code: string | null;
    name: string | null;
    before: HousingImportCounts | null;
    after: HousingImportCounts | null;
  }[];
  rejects: { reason: string; count: number }[];
  lostCorrections: string[];
  alerts: string[];
}

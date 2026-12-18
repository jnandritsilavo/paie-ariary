import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const lib = require("./paie-ariary.js");

export const {
  VERSION,
  MONTANT_MAX,
  HEURES_MENSUELLES,
  BAREMES,
  obtenirBareme,
  verifierBareme,
  smePour,
  plafondCotisations,
  calculerIrsa,
  tauxHoraire,
  heuresSupplementaires,
  elementsDuMois,
  calculerBulletin,
  brutPourNet,
  calculerPaie,
  livreDePaieCSV,
  etatCotisationsCSV,
  etatIrsaCSV,
  lireCSV,
  lireSalariesCSV,
  lireMontant,
  lirePeriode,
  libellePeriode,
  formaterAriary,
  formaterNombre,
  nomComplet
} = lib;

export default lib;

export type Montant = number | string;

export interface Tranche { jusqua: number | null; taux: number; }

export interface Bareme {
  id: string;
  libelle: string;
  /** Historique du SME (AAAA-MM → montant), qui fixe le plafond des cotisations. */
  sme: { depuis: string; montant: number }[];
  plafondMultipleSme: number;
  cnaps: { salarie: number; employeur: number; employeurAgricole: number; plafonne: boolean };
  sanitaire: { nom: string; salarie: number; employeur: number; plafonne: boolean };
  autresChargesPatronales: { code?: string; libelle: string; taux: number; plafonne?: boolean }[];
  irsa: {
    tranches: Tranche[];
    minimum: number;
    minimumSousSeuil: boolean;
    reductionParPersonne: number;
    personnesMax: number | null;
    arrondiBase: number;
  };
}

export interface Element { libelle: string; montant: Montant; cotisable?: boolean; imposable?: boolean; }
export interface Retenue { libelle: string; montant: Montant; }

export interface Salarie {
  matricule?: string; nom?: string; prenoms?: string; fonction?: string; categorie?: string;
  numeroCnaps?: string; dateEmbauche?: string;
  salaireBase: Montant;
  personnesACharge?: number | string;
  regimeCnaps?: "general" | "agricole";
  elements?: Element[];
  retenues?: Retenue[];
}

export interface Variables {
  primeImposable?: Montant; heuresSup30?: number | string; heuresSup50?: number | string;
  absence?: Montant; indemniteNonImposable?: Montant; avance?: Montant;
}

export interface OptionsBulletin {
  periode: string;
  bareme?: string | Bareme;
  variables?: Variables;
  majoration1?: number;
  majoration2?: number;
  heuresMensuelles?: number;
}

export interface ResultatIrsa {
  baseImposable: number; baseArrondie: number;
  tranches: { de: number; a: number | null; taux: number; base: number; impot: number }[];
  impotBrut: number; personnesACharge: number; reduction: number; minimumApplique: boolean; irsa: number;
}

export interface Cotisation {
  code: string; libelle: string; assiette: number;
  tauxSalarie: number; salarie: number; tauxEmployeur: number; employeur: number;
}

export interface Bulletin {
  periode: string; libellePeriode: string; bareme: { id: string; libelle: string };
  salarie: Required<Omit<Salarie, "salaireBase" | "elements" | "retenues" | "personnesACharge">> & { personnesACharge: number };
  gains: { libelle: string; montant: number; cotisable: boolean; imposable: boolean }[];
  brut: number; baseCotisable: number; plafond: number;
  cotisations: Cotisation[]; cotisationsSalarie: number;
  irsa: ResultatIrsa; net: number;
  retenues: { libelle: string; montant: number }[]; totalRetenues: number; netAPayer: number;
  chargesEmployeur: number; coutEmployeur: number; alertes: string[];
}

export interface Totaux {
  effectif: number; brut: number; baseCotisable: number;
  cnapsAssiette: number; cnapsSalarie: number; cnapsEmployeur: number; cnapsTotal: number;
  sanitaireAssiette: number; sanitaireSalarie: number; sanitaireEmployeur: number; sanitaireTotal: number;
  autresChargesEmployeur: number; irsa: number; net: number; retenues: number; netAPayer: number;
  chargesEmployeur: number; coutEmployeur: number;
}

export interface Paie { periode: string; libellePeriode: string; bareme: { id: string; libelle: string }; bulletins: Bulletin[]; totaux: Totaux; }

export const VERSION: string;
export const MONTANT_MAX: number;
export const HEURES_MENSUELLES: number;
export const BAREMES: Record<string, Bareme>;
export function obtenirBareme(bareme?: string | Bareme): Bareme;
export function verifierBareme(bareme: Bareme): void;
export function smePour(bareme: string | Bareme, periode: string): number;
export function plafondCotisations(bareme: string | Bareme, periode: string): number;
export function calculerIrsa(baseImposable: Montant, personnesACharge: number | string, bareme?: string | Bareme): ResultatIrsa;
export function tauxHoraire(salaireBase: Montant, heuresMensuelles?: number): number;
export function heuresSupplementaires(salaireBase: Montant, heures: number | string, majoration: number | string, heuresMensuelles?: number): number;
export function elementsDuMois(salaireBase: Montant, variables: Variables, options?: Partial<OptionsBulletin>): { elements: Element[]; retenues: Retenue[] };
export function calculerBulletin(salarie: Salarie, options: OptionsBulletin): Bulletin;
export function brutPourNet(net: Montant, options?: { periode?: string; bareme?: string | Bareme; personnesACharge?: number; regimeCnaps?: "general" | "agricole" }): { brut: number; net: number };
export function calculerPaie(salaries: Salarie[], options: Omit<OptionsBulletin, "variables"> & { variables?: Record<string, Variables> }): Paie;
export function livreDePaieCSV(paie: Paie): string;
export function etatCotisationsCSV(paie: Paie, organisme: "cnaps" | "sanitaire"): string;
export function etatIrsaCSV(paie: Paie): string;
export function lireCSV(texte: string): string[][];
export function lireSalariesCSV(texte: string): { salaries: Salarie[]; variables: Record<string, Variables>; colonnesIgnorees: string[] };
export function lireMontant(valeur: Montant, nom?: string, negatifPermis?: boolean): number;
export function lirePeriode(valeur: string): string;
export function libellePeriode(periode: string): string;
export function formaterAriary(n: number): string;
export function formaterNombre(n: number): string;
export function nomComplet(s: { nom?: string; prenoms?: string; matricule?: string }): string;

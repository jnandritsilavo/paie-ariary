# paie-ariary

[![Tests](https://github.com/jnandritsilavo/paie-ariary/actions/workflows/tests.yml/badge.svg)](https://github.com/jnandritsilavo/paie-ariary/actions/workflows/tests.yml)
[![Licence MIT](https://img.shields.io/badge/licence-MIT-green.svg)](LICENSE)

**Calculer la paie à Madagascar : CNaPS, OSTIE, IRSA, salaire net, coût employeur, bulletins de paie et états du mois.**
Pour les gérants de PME, les responsables administratifs et financiers, les comptables et les associations qui font la paie eux-mêmes, souvent dans Excel.

*English version below.*

Exemple pour un salaire de 450 000 Ar avec 3 personnes à charge (décembre 2026) :

| Salaire brut | CNaPS 1 % | OSTIE 1 % | IRSA | Net à payer | Charges patronales | Coût employeur |
|---:|---:|---:|---:|---:|---:|---:|
| 450 000 Ar | 4 500 Ar | 4 500 Ar | 3 000 Ar | 438 000 Ar | 81 000 Ar | 531 000 Ar |

L'IRSA calculé est de 6 600 Ar, moins 6 000 Ar de réduction pour les 3 personnes à charge, soit 600 Ar : c'est donc le minimum de perception de 3 000 Ar qui s'applique.

![Bulletin de paie produit par la page web, avec des données fictives](docs/bulletin.png)

Toutes les données des exemples sont **fictives**. L'outil ne se connecte à rien : tout se calcule dans votre navigateur ou sur votre ordinateur.

---

## 1. Page web

Ouvrez `index.html` dans un navigateur, directement depuis votre disque : aucune connexion n'est nécessaire, rien n'est envoyé. Les données restent dans le navigateur de cet ordinateur.

| Onglet | Ce qu'il fait |
|---|---|
| Calculer un salaire | Du brut au net, ou le brut à prévoir pour un net voulu, avec le coût employeur. |
| Entreprise | Raison sociale, adresse, NIF, STAT, numéros CNaPS et organisme sanitaire, pour l'en-tête des bulletins. |
| Salariés | Fiches des salariés, éléments fixes (prime d'ancienneté, indemnité de transport…), import d'un fichier CSV, sauvegarde dans un fichier. |
| Paie du mois | Primes, heures supplémentaires, absences, indemnités et avances du mois, avec le net à payer de chacun. |
| Bulletins | Un bulletin par salarié, net en lettres en français et en malgache, à imprimer ou à enregistrer en PDF (un bulletin par page). |
| États du mois | Livre de paie, montants à verser à la CNaPS, à l'organisme sanitaire et au titre de l'IRSA, exports CSV pour Excel. |
| Barème | Tous les taux et les tranches, modifiables, pour suivre les lois de finances. |

Pensez à **enregistrer une copie** (onglet Salariés) : un nettoyage du navigateur efface les données.

## 2. Ligne de commande

Avec Node.js 18 ou plus récent :

```bash
npx github:jnandritsilavo/paie-ariary --brut "450 000" --personnes 3 --periode 2026-12
```

```text
Paie de décembre 2026 — barème Loi de finances 2026 (loi n° 2025-021)

Salaire de base                           450 000 Ar
Salaire brut                              450 000 Ar
CNaPS salarié 1 %                          -4 500 Ar
OSTIE salarié 1 %                          -4 500 Ar
IRSA                                       -3 000 Ar  (base 441 000 Ar, réduction 6 000 Ar, minimum de perception)
Salaire net                               438 000 Ar
Net à payer                               438 000 Ar

CNaPS employeur 13 %                       58 500 Ar
OSTIE employeur 5 %                        22 500 Ar
Coût employeur                            531 000 Ar
```

Dans le dossier du projet, `node bin/paie-ariary.js` fait la même chose. Autres exemples :

```bash
paie-ariary net 1000000 --personnes 1                       # brut à prévoir pour 1 000 000 Ar net
paie-ariary --brut 800000 --hs30 8 --prime 50000 --avance 100000
paie-ariary mois exemples/salaries.csv --periode 2026-12 > livre-de-paie.csv
paie-ariary mois exemples/salaries.csv --periode 2026-12 --cnaps > cnaps.csv
paie-ariary mois exemples/salaries.csv --periode 2026-12 --irsa > irsa.csv
paie-ariary --help
```

Le fichier CSV des salariés (séparateur `;` ou `,`, une ligne d'en-tête) peut contenir ces colonnes ; seule `salaire_base` est obligatoire :

`matricule ; nom ; prenoms ; fonction ; categorie ; numero_cnaps ; date_embauche ; salaire_base ; personnes_a_charge ; regime_cnaps ; prime_imposable ; heures_sup_30 ; heures_sup_50 ; absence ; indemnite_non_imposable ; avance`

Voir [exemples/salaries.csv](exemples/salaries.csv). La page web lit le même format.

## 3. Bibliothèque JavaScript

Sans dépendance, pour le navigateur (`<script src="paie-ariary.js">` → `window.PaieAriary`) et Node.js (CommonJS ou ES modules, types TypeScript fournis).

```js
const { calculerBulletin, calculerPaie, brutPourNet, livreDePaieCSV } = require("paie-ariary");

const b = calculerBulletin(
  {
    matricule: "M001", nom: "RAKOTO", salaireBase: 600000, personnesACharge: 1,
    elements: [
      { libelle: "Prime de rendement", montant: 100000 },
      { libelle: "Indemnité de transport", montant: 40000, cotisable: false, imposable: false }
    ],
    retenues: [{ libelle: "Remboursement de prêt", montant: 50000 }]
  },
  { periode: "2026-12", bareme: "2026" }
);
b.brut;          // 740 000
b.irsa.irsa;     // 42 700
b.netAPayer;     // 633 300
b.coutEmployeur; // 866 000

brutPourNet(1000000, { personnesACharge: 1, periode: "2026-12" }); // { brut: 1 154 960, net: 1 000 000 }

const paie = calculerPaie(salaries, { periode: "2026-12", variables: { M001: { heuresSup30: 8, avance: 100000 } } });
paie.totaux;  // brut, CNaPS, OSTIE, IRSA, net à payer, coût employeur
livreDePaieCSV(paie); // texte CSV pour Excel
```

Autres fonctions : `calculerIrsa`, `plafondCotisations`, `tauxHoraire`, `heuresSupplementaires`, `etatCotisationsCSV`, `etatIrsaCSV`, `lireSalariesCSV`, `obtenirBareme`, `BAREMES`.

## Règles de calcul

| Élément | Règle appliquée par défaut |
|---|---|
| CNaPS | 1 % salarié, 13 % employeur (8 % au régime agricole), sur le salaire cotisable plafonné. |
| Organisme sanitaire (OSTIE, SMIE…) | 1 % salarié, 5 % employeur, sur le salaire cotisable plafonné. Le nom de l'organisme se change dans le barème. |
| Plafond des cotisations | 8 fois le salaire minimum d'embauche (SME) du mois : 315 000 Ar depuis le 1er octobre 2026, soit 2 520 000 Ar. |
| Base de l'IRSA | Salaire imposable moins les cotisations salariales, arrondi à la centaine d'ariary inférieure. |
| Tranches de l'IRSA | 0 % jusqu'à 350 000 Ar, 5 % jusqu'à 400 000, 10 % jusqu'à 500 000, 15 % jusqu'à 600 000, 20 % jusqu'à 4 000 000, 25 % au-delà (loi de finances 2026). |
| Réduction | 2 000 Ar par personne à charge, sans faire descendre l'impôt sous zéro. |
| Minimum de perception | 3 000 Ar en 2026 ; le barème 2027 prévoit 5 000 Ar. Appliqué même sous la première tranche, ce qui se règle dans le barème. |
| Heures supplémentaires | Taux horaire = salaire de base ÷ 173,33 h, majoré de 30 % ou 50 % (réglables). Comptées cotisables et imposables. |
| Avances et prêts | Retenus sur le net, sans effet sur les cotisations ni sur l'IRSA. |
| Arrondis | Cotisations à l'ariary le plus proche, IRSA à l'ariary inférieur par tranche. |

### À vérifier avant chaque paie

Les taux changent avec les lois de finances et les décrets, et les sources publiques ne disent pas toutes la même chose. Contrôlez en particulier :

- **le barème 2027** : la loi de finances 2027 a été votée le 11 décembre 2026 ; le minimum de perception à 5 000 Ar vient du projet de loi. Vérifiez le texte publié au Journal officiel ;
- **le minimum de perception sous 350 000 Ar** : certaines sources l'appliquent à tous les salaires, d'autres seulement au-dessus de 350 000 Ar. Le réglage « Minimum dû même sous la première tranche » permet les deux ;
- **le plafond** : il suit le SME. L'historique du barème contient 262 680 Ar, 300 000 Ar (annoncé au 1er mars 2026) et 315 000 Ar (1er octobre 2026, décret n° 2026-1358) ;
- **les exonérations** : certaines heures supplémentaires et indemnités peuvent être exonérées. Déclarez-les comme éléments non imposables si c'est votre cas ;
- **les autres charges** (formation professionnelle, mutuelle…) : ajoutez-les dans le barème si votre entreprise y est soumise.

Les états produits aident à remplir les déclarations ; ils ne remplacent pas les formulaires officiels de la CNaPS, de l'organisme sanitaire et de la DGI. **Calculs indicatifs : vérifiez le résultat avant de payer.**

## Tests

```bash
npm test
```

Les tests couvrent le barème de l'IRSA tranche par tranche, l'arrondi de la base, le minimum de perception, la réduction pour personnes à charge, le plafond, le régime agricole, les éléments non imposables, les heures supplémentaires, le calcul du brut pour un net voulu, les totaux du mois, l'import CSV, les exports et la ligne de commande.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html`, `app.js` | La page web. |
| `paie-ariary.js` | Le moteur de calcul (navigateur et Node.js). |
| `ariary-lettres.js` | Le net en toutes lettres, en français et en malgache, repris de [ariary-lettres](https://github.com/jnandritsilavo/ariary-lettres). |
| `bin/paie-ariary.js` | La ligne de commande. |
| `exemples/salaries.csv` | Un fichier de salariés fictifs. |

---

## English

**Payroll for Madagascar, offline.** Computes CNaPS (social security) and health insurance contributions (OSTIE, SMIE…), IRSA income tax, net pay and employer cost; prints payslips (net amount in words in French and Malagasy) and monthly reports (payroll ledger, CNaPS, health insurance and IRSA summaries as CSV).

- **Web page**: open `index.html`, no internet connection needed, nothing is sent anywhere. Data stays in the browser; save a backup file.
- **CLI**: `npx github:jnandritsilavo/paie-ariary --brut 450000 --personnes 3`, `paie-ariary net 1000000`, `paie-ariary mois employees.csv --periode 2026-12`.
- **Library**: `calculerBulletin`, `calculerPaie`, `brutPourNet`, `calculerIrsa` and CSV exports, no dependencies, TypeScript types included.

Default rates follow the 2026 finance law (IRSA brackets 0/5/10/15/20/25 %, 3,000 Ar minimum, 2,000 Ar per dependent) and the 2027 law (5,000 Ar minimum, to be confirmed in the Official Journal). Every rate is editable. Results are indicative: check them before paying anyone.

## Licence

[MIT](LICENSE)

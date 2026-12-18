#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const lib = require("../paie-ariary.js");

const AIDE = `paie-ariary : calculer la paie à Madagascar (CNaPS, OSTIE, IRSA, net, coût employeur).

Utilisation :
  paie-ariary --brut N [options]            calculer le net d'un salaire
  paie-ariary net N [options]               trouver le brut qui donne ce net
  paie-ariary mois salaries.csv [options]   paie de tous les salariés d'un fichier

Options :
  --brut N               salaire de base mensuel en ariary (ex. "450 000")
  --personnes N          personnes à charge (réduction d'IRSA)
  --prime N              prime imposable du mois
  --hs30 H, --hs50 H     heures supplémentaires majorées de 30 % et de 50 %
  --non-imposable N      indemnité ni cotisable ni imposable (transport…)
  --avance N             avance à retenir sur le net
  --agricole             régime agricole de la CNaPS (8 % employeur)
  --periode AAAA-MM      mois de paie (défaut : mois en cours)
  --bareme 2026|2027     barème fourni (défaut : selon l'année de la période)
  --bareme-fichier F     barème complet dans un fichier JSON

Sortie pour « mois » :
  --livre                livre de paie au format CSV (défaut)
  --cnaps, --sanitaire   récapitulatif des cotisations au format CSV
  --irsa                 état IRSA au format CSV
  --json                 tout le calcul au format JSON

  --help                 cette aide       --version   la version

Les barèmes changent : vérifiez-les avant chaque paie. Calculs indicatifs.`;

function lireArguments(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { opts._.push(a); continue; }
    const [nom, valeurInline] = a.slice(2).split(/=(.*)/s);
    const drapeaux = ["agricole", "livre", "cnaps", "sanitaire", "irsa", "json", "help", "version"];
    if (drapeaux.includes(nom)) { opts[nom] = true; continue; }
    const valeur = valeurInline !== undefined ? valeurInline : argv[++i];
    if (valeur === undefined) throw new Error(`L'option --${nom} attend une valeur.`);
    opts[nom] = valeur;
  }
  return opts;
}

function periodeParDefaut() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function choisirBareme(opts, periode) {
  if (opts["bareme-fichier"]) return JSON.parse(fs.readFileSync(opts["bareme-fichier"], "utf8"));
  if (opts.bareme) return String(opts.bareme);
  const annee = periode.slice(0, 4);
  return lib.BAREMES[annee] ? annee : annee < "2026" ? "2026" : Object.keys(lib.BAREMES).sort().at(-1);
}

const A = lib.formaterAriary;
const ligne = (libelle, valeur, note) => `${libelle.padEnd(36)}${String(valeur).padStart(16)}${note ? "  " + note : ""}`;

function afficherBulletin(b) {
  const out = [];
  out.push(`Paie de ${b.libellePeriode} — barème ${b.bareme.libelle}`);
  out.push("");
  for (const g of b.gains) out.push(ligne(g.libelle.slice(0, 35), A(g.montant), g.cotisable && g.imposable ? "" : "(non cotisable, non imposable)"));
  out.push(ligne("Salaire brut", A(b.brut)));
  for (const c of b.cotisations) {
    if (c.salarie) out.push(ligne(`${c.libelle} salarié ${lib.formaterNombre(c.tauxSalarie)} %`, "-" + A(c.salarie), c.assiette < b.baseCotisable ? `(plafond ${A(c.assiette)})` : ""));
  }
  const i = b.irsa;
  const detail = [];
  if (i.reduction) detail.push(`réduction ${A(i.reduction)}`);
  if (i.minimumApplique) detail.push("minimum de perception");
  out.push(ligne("IRSA", "-" + A(i.irsa), `(base ${A(i.baseArrondie)}${detail.length ? ", " + detail.join(", ") : ""})`));
  out.push(ligne("Salaire net", A(b.net)));
  for (const r of b.retenues) out.push(ligne(r.libelle.slice(0, 35), "-" + A(r.montant)));
  out.push(ligne("Net à payer", A(b.netAPayer)));
  out.push("");
  for (const c of b.cotisations) out.push(ligne(`${c.libelle} employeur ${lib.formaterNombre(c.tauxEmployeur)} %`, A(c.employeur)));
  out.push(ligne("Coût employeur", A(b.coutEmployeur)));
  for (const al of b.alertes) out.push("", "Attention : " + al);
  return out.join("\n");
}

function principal(argv) {
  const opts = lireArguments(argv);
  if (opts.help) return console.log(AIDE);
  if (opts.version) return console.log(lib.VERSION);
  const periode = lib.lirePeriode(opts.periode || periodeParDefaut());
  const bareme = choisirBareme(opts, periode);
  const commande = opts._[0];

  if (commande === "mois") {
    const fichier = opts._[1];
    if (!fichier) throw new Error("Indiquez le fichier CSV des salariés : paie-ariary mois salaries.csv");
    const { salaries, variables, colonnesIgnorees } = lib.lireSalariesCSV(fs.readFileSync(fichier, "utf8"));
    if (colonnesIgnorees.length) process.stderr.write(`Colonnes ignorées : ${colonnesIgnorees.join(", ")}\n`);
    const paie = lib.calculerPaie(salaries, { periode, bareme, variables });
    if (opts.json) return process.stdout.write(JSON.stringify(paie, null, 2) + "\n");
    if (opts.cnaps) return process.stdout.write(lib.etatCotisationsCSV(paie, "cnaps"));
    if (opts.sanitaire) return process.stdout.write(lib.etatCotisationsCSV(paie, "sanitaire"));
    if (opts.irsa) return process.stdout.write(lib.etatIrsaCSV(paie));
    return process.stdout.write(lib.livreDePaieCSV(paie));
  }

  if (commande === "net") {
    const voulu = opts._[1];
    if (!voulu) throw new Error("Indiquez le net voulu : paie-ariary net 500000");
    const r = lib.brutPourNet(voulu, { periode, bareme, personnesACharge: Number(opts.personnes || 0), regimeCnaps: opts.agricole ? "agricole" : "general" });
    const b = lib.calculerBulletin({ salaireBase: r.brut, personnesACharge: Number(opts.personnes || 0), regimeCnaps: opts.agricole ? "agricole" : "general" }, { periode, bareme });
    console.log(`Pour un net de ${A(lib.lireMontant(voulu))}, il faut un brut de ${A(r.brut)}.\n`);
    return console.log(afficherBulletin(b));
  }

  if (commande !== undefined) throw new Error(`Commande inconnue : « ${commande} ». Voir paie-ariary --help`);
  if (opts.brut === undefined) return console.log(AIDE);
  const b = lib.calculerBulletin({
    salaireBase: opts.brut,
    personnesACharge: opts.personnes || 0,
    regimeCnaps: opts.agricole ? "agricole" : "general"
  }, {
    periode, bareme,
    variables: { primeImposable: opts.prime, heuresSup30: opts.hs30, heuresSup50: opts.hs50, indemniteNonImposable: opts["non-imposable"], avance: opts.avance }
  });
  if (opts.json) return process.stdout.write(JSON.stringify(b, null, 2) + "\n");
  console.log(afficherBulletin(b));
}

try {
  principal(process.argv.slice(2));
} catch (e) {
  process.stderr.write(`Erreur : ${e.message}\n`);
  process.exitCode = 1;
}

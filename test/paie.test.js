"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const p = require("..");

test("exemple courant : 450 000 Ar, 3 personnes à charge → minimum de 3 000 Ar, net 438 000 Ar", () => {
  const b = p.calculerBulletin({ salaireBase: 450000, personnesACharge: 3 }, { periode: "2026-12" });
  assert.equal(b.brut, 450000);
  assert.equal(b.cotisationsSalarie, 9000);
  assert.equal(b.irsa.baseArrondie, 441000);
  assert.equal(b.irsa.impotBrut, 6600); // 2 500 + 4 100
  assert.equal(b.irsa.reduction, 6000);
  assert.equal(b.irsa.minimumApplique, true);
  assert.equal(b.irsa.irsa, 3000);
  assert.equal(b.net, 438000);
  assert.equal(b.chargesEmployeur, 450000 * 0.18);
  assert.equal(b.coutEmployeur, 531000);
});

test("IRSA par tranches : chaque tranche n'est taxée qu'à son taux", () => {
  const r = p.calculerIrsa(1000000, 0, "2026");
  // 0 + 2 500 + 10 000 + 15 000 + 80 000
  assert.equal(r.impotBrut, 107500);
  assert.equal(r.irsa, 107500);
  const haut = p.calculerIrsa(5000000, 0, "2026");
  // 27 500 jusqu'à 600 000, 20 % de 3 400 000, 25 % de 1 000 000
  assert.equal(haut.impotBrut, 27500 + 680000 + 250000);
});

test("la base imposable est arrondie à la centaine inférieure", () => {
  const r = p.calculerIrsa(784372, 0, "2026");
  assert.equal(r.baseArrondie, 784300);
  assert.equal(r.impotBrut, 27500 + Math.floor((784300 - 600000) * 0.2));
});

test("minimum de perception : 3 000 Ar en 2026, 5 000 Ar en 2027, réglable sous le seuil", () => {
  assert.equal(p.calculerIrsa(300000, 0, "2026").irsa, 3000);
  assert.equal(p.calculerIrsa(300000, 0, "2027").irsa, 5000);
  const b = p.obtenirBareme("2026");
  b.irsa.minimumSousSeuil = false;
  assert.equal(p.calculerIrsa(300000, 0, b).irsa, 0);
  assert.equal(p.calculerIrsa(360000, 0, b).irsa, 3000); // 500 Ar calculés → minimum
  assert.equal(p.calculerIrsa(0, 0, "2026").irsa, 0, "pas d'impôt sans salaire");
});

test("la réduction pour personnes à charge ne descend pas sous zéro et peut être plafonnée", () => {
  const r = p.calculerIrsa(380000, 5, "2026");
  assert.equal(r.impotBrut, 1500);
  assert.equal(r.reduction, 1500);
  assert.equal(r.irsa, 3000);
  const b = p.obtenirBareme("2026");
  b.irsa.personnesMax = 2;
  assert.equal(p.calculerIrsa(1000000, 5, b).reduction, 4000);
});

test("plafond des cotisations : 8 fois le SME de la période", () => {
  assert.equal(p.smePour("2026", "2026-01"), 262680);
  assert.equal(p.smePour("2026", "2026-05"), 300000);
  assert.equal(p.smePour("2026", "2026-12"), 315000);
  assert.equal(p.plafondCotisations("2026", "2026-12"), 2520000);
  const b = p.calculerBulletin({ salaireBase: 5000000 }, { periode: "2026-12" });
  assert.equal(b.cotisations[0].assiette, 2520000);
  assert.equal(b.cotisations[0].salarie, 25200);
  assert.equal(b.cotisations[0].employeur, 327600);
  assert.equal(b.cotisations[1].salarie, 25200);
  assert.equal(b.cotisations[1].employeur, 126000);
});

test("régime agricole de la CNaPS : 8 % pour l'employeur", () => {
  const b = p.calculerBulletin({ salaireBase: 400000, regimeCnaps: "agricole" }, { periode: "2026-12" });
  assert.equal(b.cotisations[0].tauxEmployeur, 8);
  assert.equal(b.cotisations[0].employeur, 32000);
});

test("éléments non cotisables et non imposables, retenues après impôt", () => {
  const b = p.calculerBulletin({
    salaireBase: 600000,
    personnesACharge: 1,
    elements: [
      { libelle: "Prime de rendement", montant: 100000 },
      { libelle: "Indemnité de transport", montant: 40000, cotisable: false, imposable: false }
    ],
    retenues: [{ libelle: "Remboursement de prêt", montant: 50000 }]
  }, { periode: "2026-12" });
  assert.equal(b.brut, 740000);
  assert.equal(b.baseCotisable, 700000);
  assert.equal(b.cotisationsSalarie, 14000);
  assert.equal(b.irsa.baseImposable, 686000);
  assert.equal(b.irsa.impotBrut, 27500 + 17200);
  assert.equal(b.irsa.irsa, 27500 + 17200 - 2000);
  assert.equal(b.net, 740000 - 14000 - 42700);
  assert.equal(b.netAPayer, b.net - 50000);
});

test("variables du mois : heures supplémentaires, absence, avance", () => {
  assert.equal(p.tauxHoraire(346660), 2000);
  assert.equal(p.heuresSupplementaires(346660, 10, 30), 26000);
  const b = p.calculerBulletin({ salaireBase: 346660 }, {
    periode: "2026-12",
    variables: { heuresSup30: "10", heuresSup50: "2,5", absence: "20 000", avance: 30000 }
  });
  assert.equal(b.gains.length, 4);
  assert.equal(b.brut, 346660 + 26000 + 7500 - 20000);
  assert.equal(b.totalRetenues, 30000);
});

test("alertes : salaire sous le SME, net à payer négatif", () => {
  const b = p.calculerBulletin({ salaireBase: 200000, retenues: [{ libelle: "Avance", montant: 300000 }] }, { periode: "2026-12" });
  assert.equal(b.alertes.length, 2);
});

test("brut pour un net voulu", () => {
  for (const net of [300000, 438000, 1000000, 2500000, 7000000]) {
    const r = p.brutPourNet(net, { personnesACharge: 1, periode: "2026-12" });
    assert.ok(r.net >= net);
    const moins = p.calculerBulletin({ salaireBase: r.brut - 1, personnesACharge: 1 }, { periode: "2026-12" }).net;
    assert.ok(moins < net, "le brut trouvé est le plus petit possible");
  }
});

test("paie du mois : totaux cohérents avec les bulletins", () => {
  const salaries = [
    { matricule: "A1", nom: "RAKOTO", prenoms: "Jean", salaireBase: 450000, personnesACharge: 3 },
    { matricule: "A2", nom: "RASOA", prenoms: "Marie", salaireBase: 1200000, personnesACharge: 1 },
    { matricule: "A3", nom: "RABE", salaireBase: 3500000 }
  ];
  const paie = p.calculerPaie(salaries, { periode: "2026-12", variables: { A2: { primeImposable: 100000, avance: 50000 } } });
  const t = paie.totaux;
  assert.equal(t.effectif, 3);
  assert.equal(t.brut, 450000 + 1300000 + 3500000);
  assert.equal(t.netAPayer, paie.bulletins.reduce((s, b) => s + b.netAPayer, 0));
  assert.equal(t.netAPayer, t.brut - t.cnapsSalarie - t.sanitaireSalarie - t.irsa - t.retenues);
  assert.equal(t.coutEmployeur, t.brut + t.cnapsEmployeur + t.sanitaireEmployeur);
  for (const b of paie.bulletins) {
    assert.equal(b.net, b.brut - b.cotisationsSalarie - b.irsa.irsa);
    assert.ok(Number.isInteger(b.netAPayer));
  }
});

test("matricule en double refusé, erreurs claires", () => {
  assert.throws(() => p.calculerPaie([{ matricule: "X", salaireBase: 1 }, { matricule: "X", salaireBase: 2 }], { periode: "2026-12" }), /deux fois/);
  assert.throws(() => p.calculerBulletin({ salaireBase: "abc" }, { periode: "2026-12" }), /entier/);
  assert.throws(() => p.calculerBulletin({ salaireBase: 1 }, { periode: "2026-13" }), /AAAA-MM/);
  assert.throws(() => p.obtenirBareme("1999"), /inconnu/);
  const b = p.obtenirBareme("2026");
  b.irsa.tranches = [{ jusqua: 500, taux: 0 }, { jusqua: 400, taux: 5 }, { jusqua: null, taux: 10 }];
  assert.throws(() => p.calculerIrsa(1000, 0, b), /augmenter/);
});

test("autres charges patronales réglables", () => {
  const b = p.obtenirBareme("2026");
  b.autresChargesPatronales = [{ code: "fmfp", libelle: "FMFP", taux: 1 }];
  const r = p.calculerBulletin({ salaireBase: 500000 }, { periode: "2026-12", bareme: b });
  assert.equal(r.chargesEmployeur, 65000 + 25000 + 5000);
  assert.equal(r.cotisations[2].employeur, 5000);
});

test("le barème fourni n'est pas modifié par les calculs", () => {
  const avant = JSON.stringify(p.BAREMES);
  const b = p.obtenirBareme("2026");
  b.irsa.minimum = 99999;
  p.calculerBulletin({ salaireBase: 500000 }, { periode: "2026-12" });
  assert.equal(JSON.stringify(p.BAREMES), avant);
});

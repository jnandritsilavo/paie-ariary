"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const p = require("..");

test("lecture CSV : séparateur ; ou , et guillemets", () => {
  assert.deepEqual(p.lireCSV('a;b\r\n"x;1";"dit ""bonjour"""\n'), [["a", "b"], ["x;1", 'dit "bonjour"']]);
  assert.deepEqual(p.lireCSV("a,b\n1,2"), [["a", "b"], ["1", "2"]]);
});

test("import du fichier d'exemple", () => {
  const texte = fs.readFileSync(path.join(__dirname, "..", "exemples", "salaries.csv"), "utf8");
  const { salaries, variables } = p.lireSalariesCSV(texte);
  assert.equal(salaries.length, 5);
  assert.equal(salaries[0].matricule, "M001");
  assert.equal(typeof salaries[0].salaireBase, "number");
  const paie = p.calculerPaie(salaries, { periode: "2026-12", variables });
  assert.equal(paie.bulletins.length, 5);
  assert.ok(paie.totaux.netAPayer > 0);
});

test("import : en-têtes avec accents et colonnes inconnues signalées", () => {
  const r = p.lireSalariesCSV("Matricule;Nom;Salaire de base;Personnes à charge;Couleur\nX1;RABE;\"500 000\";2;bleu\n");
  assert.equal(r.salaries[0].salaireBase, 500000);
  assert.equal(r.salaries[0].personnesACharge, 2);
  assert.deepEqual(r.colonnesIgnorees, ["Couleur"]);
  assert.throws(() => p.lireSalariesCSV("Nom\nRABE\n"), /salaire_base/);
  assert.throws(() => p.lireSalariesCSV("nom;salaire_base\nRABE;beaucoup\n"), /Ligne 2/);
});

test("exports CSV : BOM, totaux, protection contre les formules", () => {
  const paie = p.calculerPaie([
    { matricule: "1", nom: "=HYPERLINK(1)", salaireBase: 500000 },
    { matricule: "2", nom: "RABE", salaireBase: 800000 }
  ], { periode: "2026-12" });
  const livre = p.livreDePaieCSV(paie);
  assert.ok(livre.startsWith("\ufeffMatricule;"));
  assert.ok(livre.includes("'=HYPERLINK(1)"));
  const derniere = livre.trim().split("\r\n").at(-1).split(";");
  assert.equal(derniere[0], "TOTAL");
  assert.equal(Number(derniere[13]), paie.totaux.netAPayer);
  assert.ok(p.etatCotisationsCSV(paie, "cnaps").includes("TOTAL"));
  assert.ok(p.etatIrsaCSV(paie).includes(String(paie.totaux.irsa)));
  assert.throws(() => p.etatCotisationsCSV(paie, "autre"), /inconnu/);
});

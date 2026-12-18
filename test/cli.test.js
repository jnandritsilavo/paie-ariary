"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const path = require("node:path");

const bin = path.join(__dirname, "..", "bin", "paie-ariary.js");
const exemple = path.join(__dirname, "..", "exemples", "salaries.csv");
const lancer = (...args) => execFileSync(process.execPath, [bin, ...args], { encoding: "utf8" });

test("un salaire : net et coût employeur", () => {
  const sortie = lancer("--brut", "450 000", "--personnes", "3", "--periode", "2026-12");
  assert.match(sortie, /Net à payer\s+438\s000\u00a0Ar/);
  assert.match(sortie, /Coût employeur\s+531\s000\u00a0Ar/);
});

test("brut pour un net voulu", () => {
  assert.match(lancer("net", "1000000", "--periode", "2026-12", "--personnes", "1"), /brut de 1\s154\s960/);
});

test("paie d'un mois depuis un CSV : livre, états, JSON", () => {
  assert.match(lancer("mois", exemple, "--periode", "2026-12"), /^\ufeffMatricule;/);
  assert.match(lancer("mois", exemple, "--periode", "2026-12", "--cnaps"), /N° CNaPS/);
  assert.match(lancer("mois", exemple, "--periode", "2026-12", "--irsa"), /IRSA retenu/);
  assert.equal(JSON.parse(lancer("mois", exemple, "--periode", "2026-12", "--json")).bulletins.length, 5);
});

test("erreur lisible et code de sortie 1", () => {
  const r = spawnSync(process.execPath, [bin, "--brut", "beaucoup"], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^Erreur : /);
});

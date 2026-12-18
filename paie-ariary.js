/*!
 * paie-ariary — calculer la paie à Madagascar : CNaPS, organisme sanitaire
 * (OSTIE, SMIE…), IRSA, salaire net, coût employeur, bulletins et états du mois.
 * Licence MIT.
 *
 * Les taux et barèmes changent avec les lois de finances et les décrets :
 * ils sont tous réglables (voir BAREMES). Vérifiez-les avant chaque paie.
 *
 * Ce fichier fonctionne tel quel :
 *   - dans un navigateur, avec <script src="paie-ariary.js"></script>
 *     (même ouvert hors ligne, depuis le disque) → objet global `PaieAriary` ;
 *   - dans Node.js, avec require("paie-ariary") ou import.
 */
(function (racine, fabrique) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = fabrique();
  } else {
    racine.PaieAriary = fabrique();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var VERSION = "1.0.0";
  /** Plus grand montant accepté : 999 999 999 999 Ar. */
  var MONTANT_MAX = 999999999999;
  /** Durée légale mensuelle pour 40 heures par semaine : 173,33 heures. */
  var HEURES_MENSUELLES = 173.33;

  // ---------------------------------------------------------------------------
  // Barèmes
  // ---------------------------------------------------------------------------

  var TRANCHES_IRSA = [
    { jusqua: 350000, taux: 0 },
    { jusqua: 400000, taux: 5 },
    { jusqua: 500000, taux: 10 },
    { jusqua: 600000, taux: 15 },
    { jusqua: 4000000, taux: 20 },
    { jusqua: null, taux: 25 }
  ];

  /**
   * Salaire minimum d'embauche (SME, catégorie M1, secteur non agricole),
   * qui sert au plafond des cotisations (8 fois le SME).
   * 262 680 Ar ; 300 000 Ar annoncés au 1er mars 2026 ;
   * 315 000 Ar au 1er octobre 2026 (décret n° 2026-1358 du 2 juin 2026).
   */
  var HISTORIQUE_SME = [
    { depuis: "2000-01", montant: 262680 },
    { depuis: "2026-03", montant: 300000 },
    { depuis: "2026-10", montant: 315000 }
  ];

  function baremeDeBase(id, libelle, minimumIrsa) {
    return {
      id: id,
      libelle: libelle,
      sme: HISTORIQUE_SME.map(function (s) { return { depuis: s.depuis, montant: s.montant }; }),
      plafondMultipleSme: 8,
      cnaps: { salarie: 1, employeur: 13, employeurAgricole: 8, plafonne: true },
      sanitaire: { nom: "OSTIE", salarie: 1, employeur: 5, plafonne: true },
      autresChargesPatronales: [],
      irsa: {
        tranches: TRANCHES_IRSA.map(function (t) { return { jusqua: t.jusqua, taux: t.taux }; }),
        minimum: minimumIrsa,
        minimumSousSeuil: true,
        reductionParPersonne: 2000,
        personnesMax: null,
        arrondiBase: 100
      }
    };
  }

  /**
   * Barèmes fournis. Ce sont des valeurs de départ, pas un avis fiscal :
   * contrôlez-les avec la DGI, la CNaPS et votre organisme sanitaire.
   */
  var BAREMES = {
    "2026": baremeDeBase("2026", "Loi de finances 2026 (loi n° 2025-021)", 3000),
    "2027": baremeDeBase("2027", "Loi de finances 2027 (minimum IRSA porté à 5 000 Ar, à confirmer au Journal officiel)", 5000)
  };

  // ---------------------------------------------------------------------------
  // Erreurs et lecture des saisies
  // ---------------------------------------------------------------------------

  function erreur(message) {
    var e = new RangeError(message);
    e.name = "PaieAriaryError";
    return e;
  }

  function nettoyer(texte) {
    return String(texte).replace(/[\s\u00a0\u202f_']/g, "");
  }

  /**
   * Lit un montant entier en ariary : 450000, "450 000", "450 000 Ar", "-20 000".
   * Les montants négatifs ne sont acceptés que si `negatifPermis` est vrai.
   */
  function lireMontant(valeur, nom, negatifPermis) {
    nom = nom || "montant";
    var etiquette = nom.charAt(0).toUpperCase() + nom.slice(1);
    var n;
    if (valeur === undefined || valeur === null || valeur === "") return 0;
    if (typeof valeur === "number") {
      n = valeur;
    } else if (typeof valeur === "string") {
      var t = nettoyer(valeur).replace(/(ariary|ar|mga)$/i, "");
      if (!/^-?\d+$/.test(t)) throw erreur(etiquette + " : « " + valeur + " » n'est pas un nombre entier d'ariary.");
      n = Number(t);
    } else {
      throw erreur(etiquette + " : la valeur doit être un nombre.");
    }
    if (!Number.isFinite(n) || Math.floor(n) !== n) throw erreur(etiquette + " : « " + valeur + " » n'est pas un nombre entier d'ariary.");
    if (n < 0 && !negatifPermis) throw erreur(etiquette + " : un montant négatif n'est pas accepté ici.");
    if (Math.abs(n) > MONTANT_MAX) throw erreur(etiquette + " : montant trop grand.");
    return n;
  }

  /** Lit un nombre décimal positif : 8, "8,5", "12.25". */
  function lireNombre(valeur, nom) {
    if (valeur === undefined || valeur === null || valeur === "") return 0;
    var n = typeof valeur === "number" ? valeur : Number(nettoyer(valeur).replace(",", "."));
    if (!Number.isFinite(n) || n < 0) throw erreur("« " + valeur + " » n'est pas un nombre valable pour " + nom + ".");
    return n;
  }

  /** Lit une période « AAAA-MM ». */
  function lirePeriode(valeur) {
    var t = String(valeur || "").trim();
    var m = /^(\d{4})-(\d{2})$/.exec(t);
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw erreur("La période doit s'écrire AAAA-MM, par exemple 2026-12 : « " + valeur + " ».");
    return t;
  }

  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

  /** "2026-12" → "décembre 2026". */
  function libellePeriode(periode) {
    var p = lirePeriode(periode);
    return MOIS[Number(p.slice(5)) - 1] + " " + p.slice(0, 4);
  }

  function copier(objet) {
    return JSON.parse(JSON.stringify(objet));
  }

  /** Choisit un barème : un identifiant ("2026") ou un objet complet. */
  function obtenirBareme(bareme) {
    if (bareme === undefined || bareme === null) return copier(BAREMES["2026"]);
    if (typeof bareme === "string" || typeof bareme === "number") {
      var b = BAREMES[String(bareme)];
      if (!b) throw erreur("Barème inconnu : « " + bareme + " ». Barèmes fournis : " + Object.keys(BAREMES).join(", ") + ".");
      return copier(b);
    }
    verifierBareme(bareme);
    return bareme;
  }

  function verifierTaux(t, nom) {
    if (typeof t !== "number" || !Number.isFinite(t) || t < 0 || t > 100) throw erreur("Taux invalide pour " + nom + " : " + t + ".");
  }

  function verifierBareme(b) {
    if (!b || typeof b !== "object") throw erreur("Barème invalide.");
    verifierTaux(b.cnaps.salarie, "CNaPS salarié");
    verifierTaux(b.cnaps.employeur, "CNaPS employeur");
    verifierTaux(b.sanitaire.salarie, "organisme sanitaire salarié");
    verifierTaux(b.sanitaire.employeur, "organisme sanitaire employeur");
    var tr = b.irsa.tranches;
    if (!Array.isArray(tr) || tr.length === 0) throw erreur("Le barème IRSA n'a pas de tranches.");
    var avant = 0;
    for (var i = 0; i < tr.length; i++) {
      verifierTaux(tr[i].taux, "la tranche IRSA " + (i + 1));
      var fin = tr[i].jusqua;
      if (fin === null || fin === undefined) {
        if (i !== tr.length - 1) throw erreur("Seule la dernière tranche IRSA peut être sans limite.");
      } else if (typeof fin !== "number" || fin <= avant) {
        throw erreur("Les limites des tranches IRSA doivent augmenter : " + fin + ".");
      } else {
        avant = fin;
      }
    }
    if (tr[tr.length - 1].jusqua !== null && tr[tr.length - 1].jusqua !== undefined) {
      throw erreur("La dernière tranche IRSA doit être sans limite (jusqua: null).");
    }
  }

  /** SME applicable pour une période, d'après l'historique du barème. */
  function smePour(bareme, periode) {
    var b = obtenirBareme(bareme);
    var p = lirePeriode(periode);
    var liste = Array.isArray(b.sme) ? b.sme.slice() : [{ depuis: "0000-01", montant: b.sme }];
    liste.sort(function (x, y) { return x.depuis < y.depuis ? -1 : 1; });
    var montant = null;
    for (var i = 0; i < liste.length; i++) if (liste[i].depuis <= p) montant = liste[i].montant;
    if (montant === null) montant = liste[0].montant;
    return montant;
  }

  /** Plafond mensuel des cotisations : 8 × SME par défaut. */
  function plafondCotisations(bareme, periode) {
    var b = obtenirBareme(bareme);
    return smePour(b, periode) * b.plafondMultipleSme;
  }

  // ---------------------------------------------------------------------------
  // Calculs élémentaires
  // ---------------------------------------------------------------------------

  /** Pourcentage d'un montant, arrondi à l'ariary le plus proche. */
  function pourcent(montant, taux) {
    return Math.round((montant * taux) / 100);
  }

  /**
   * IRSA avant réductions, par tranches, sur une base déjà arrondie.
   * Retourne { total, detail: [{ de, a, taux, base, impot }] }.
   */
  function irsaParTranches(base, tranches) {
    var detail = [];
    var total = 0;
    var debut = 0;
    for (var i = 0; i < tranches.length; i++) {
      var fin = tranches[i].jusqua;
      var haut = fin === null || fin === undefined ? Infinity : fin;
      if (base > debut) {
        var part = Math.min(base, haut) - debut;
        var impot = Math.floor((part * tranches[i].taux) / 100);
        detail.push({ de: debut + 1, a: fin === null || fin === undefined ? null : fin, taux: tranches[i].taux, base: part, impot: impot });
        total += impot;
      }
      debut = haut;
    }
    return { total: total, detail: detail };
  }

  /**
   * IRSA du mois.
   * @param baseImposable salaire imposable après cotisations salariales (non arrondi)
   * @param personnesACharge nombre de personnes à charge
   */
  function calculerIrsa(baseImposable, personnesACharge, bareme) {
    var b = obtenirBareme(bareme);
    var cfg = b.irsa;
    var brute = Math.max(0, lireMontant(baseImposable, "salaire imposable", true));
    var pas = cfg.arrondiBase || 1;
    var base = Math.floor(brute / pas) * pas;
    var personnes = Math.floor(lireNombre(personnesACharge, "les personnes à charge"));
    var personnesRetenues = cfg.personnesMax === null || cfg.personnesMax === undefined ? personnes : Math.min(personnes, cfg.personnesMax);
    var tranches = irsaParTranches(base, cfg.tranches);
    var reduction = Math.min(tranches.total, personnesRetenues * cfg.reductionParPersonne);
    var apresReduction = tranches.total - reduction;
    var seuil = cfg.tranches[0].taux === 0 ? cfg.tranches[0].jusqua : 0;
    var minimumApplique = false;
    var irsa = apresReduction;
    if (base > 0 && cfg.minimum > 0 && (cfg.minimumSousSeuil || base > seuil) && irsa < cfg.minimum) {
      irsa = cfg.minimum;
      minimumApplique = true;
    }
    return {
      baseImposable: brute,
      baseArrondie: base,
      tranches: tranches.detail,
      impotBrut: tranches.total,
      personnesACharge: personnes,
      reduction: reduction,
      minimumApplique: minimumApplique,
      irsa: irsa
    };
  }

  /** Taux horaire : salaire de base ÷ 173,33 heures, arrondi à l'ariary. */
  function tauxHoraire(salaireBase, heuresMensuelles) {
    var h = heuresMensuelles === undefined ? HEURES_MENSUELLES : lireNombre(heuresMensuelles, "les heures mensuelles");
    if (!(h > 0)) throw erreur("Les heures mensuelles doivent être positives.");
    return Math.round(lireMontant(salaireBase, "salaire de base") / h);
  }

  /** Montant d'heures supplémentaires : heures × taux horaire × (1 + majoration %). */
  function heuresSupplementaires(salaireBase, heures, majoration, heuresMensuelles) {
    var th = tauxHoraire(salaireBase, heuresMensuelles);
    return Math.round(lireNombre(heures, "les heures") * th * (1 + lireNombre(majoration, "la majoration") / 100));
  }

  // ---------------------------------------------------------------------------
  // Bulletin d'un salarié
  // ---------------------------------------------------------------------------

  function lireElements(liste, nom) {
    if (liste === undefined || liste === null) return [];
    if (!Array.isArray(liste)) throw erreur("Les " + nom + " doivent être une liste.");
    return liste.map(function (e, i) {
      if (!e || typeof e !== "object") throw erreur("Élément " + (i + 1) + " des " + nom + " invalide.");
      var libelle = String(e.libelle || "").trim();
      if (!libelle) throw erreur("Un élément des " + nom + " n'a pas de libellé.");
      return {
        libelle: libelle,
        montant: lireMontant(e.montant, "montant de « " + libelle + " »", true),
        cotisable: e.cotisable !== false,
        imposable: e.imposable !== false
      };
    });
  }

  /**
   * Éléments variables du mois, saisis simplement :
   * { primeImposable, heuresSup30, heuresSup50, absence, indemniteNonImposable, avance }
   * → éléments et retenues du bulletin.
   */
  function elementsDuMois(salaireBase, variables, options) {
    var v = variables || {};
    var o = options || {};
    var maj1 = o.majoration1 === undefined ? 30 : o.majoration1;
    var maj2 = o.majoration2 === undefined ? 50 : o.majoration2;
    var elements = [];
    var retenues = [];
    var h1 = lireNombre(v.heuresSup30, "les heures supplémentaires");
    var h2 = lireNombre(v.heuresSup50, "les heures supplémentaires");
    if (h1 > 0) elements.push({ libelle: "Heures supplémentaires " + formaterNombre(h1) + " h à " + maj1 + " %", montant: heuresSupplementaires(salaireBase, h1, maj1, o.heuresMensuelles), cotisable: true, imposable: true });
    if (h2 > 0) elements.push({ libelle: "Heures supplémentaires " + formaterNombre(h2) + " h à " + maj2 + " %", montant: heuresSupplementaires(salaireBase, h2, maj2, o.heuresMensuelles), cotisable: true, imposable: true });
    var prime = lireMontant(v.primeImposable, "prime");
    if (prime > 0) elements.push({ libelle: "Prime", montant: prime, cotisable: true, imposable: true });
    var absence = lireMontant(v.absence, "retenue pour absence");
    if (absence > 0) elements.push({ libelle: "Absence", montant: -absence, cotisable: true, imposable: true });
    var indem = lireMontant(v.indemniteNonImposable, "indemnité non imposable");
    if (indem > 0) elements.push({ libelle: "Indemnité non imposable", montant: indem, cotisable: false, imposable: false });
    var avance = lireMontant(v.avance, "avance");
    if (avance > 0) retenues.push({ libelle: "Avance sur salaire", montant: avance });
    return { elements: elements, retenues: retenues };
  }

  /**
   * Calcule le bulletin d'un salarié pour un mois.
   *
   * @param salarie {
   *   matricule, nom, prenoms, fonction, categorie, numeroCnaps, dateEmbauche,
   *   salaireBase,               // salaire de base mensuel
   *   personnesACharge,          // pour la réduction d'IRSA
   *   regimeCnaps,               // "general" (défaut) ou "agricole"
   *   elements: [{ libelle, montant, cotisable, imposable }],  // primes, indemnités…
   *   retenues: [{ libelle, montant }]  // retenues après impôt : avances, prêts…
   * }
   * @param options { periode: "AAAA-MM", bareme: "2026" | objet, variables, majoration1, majoration2 }
   */
  function calculerBulletin(salarie, options) {
    if (!salarie || typeof salarie !== "object") throw erreur("Salarié manquant.");
    var o = options || {};
    var periode = lirePeriode(o.periode);
    var b = obtenirBareme(o.bareme);
    var salaireBase = lireMontant(salarie.salaireBase, "salaire de base");
    var elements = lireElements(salarie.elements, "éléments de salaire");
    var retenues = lireElements(salarie.retenues, "retenues").map(function (r) {
      if (r.montant < 0) throw erreur("Une retenue ne peut pas être négative : « " + r.libelle + " ».");
      return { libelle: r.libelle, montant: r.montant };
    });
    if (o.variables) {
      var mois = elementsDuMois(salaireBase, o.variables, o);
      elements = elements.concat(mois.elements);
      retenues = retenues.concat(mois.retenues);
    }

    var gains = [{ libelle: "Salaire de base", montant: salaireBase, cotisable: true, imposable: true }].concat(elements);
    var brut = 0;
    var baseCotisable = 0;
    var gainsImposables = 0;
    gains.forEach(function (g) {
      brut += g.montant;
      if (g.cotisable) baseCotisable += g.montant;
      if (g.imposable) gainsImposables += g.montant;
    });
    if (brut < 0) throw erreur("Le salaire brut de " + nomComplet(salarie) + " est négatif : vérifiez les absences.");
    baseCotisable = Math.max(0, baseCotisable);

    var plafond = plafondCotisations(b, periode);
    var agricole = salarie.regimeCnaps === "agricole";
    var assietteCnaps = b.cnaps.plafonne ? Math.min(baseCotisable, plafond) : baseCotisable;
    var assietteSanitaire = b.sanitaire.plafonne ? Math.min(baseCotisable, plafond) : baseCotisable;

    var cotisations = [
      {
        code: "cnaps",
        libelle: "CNaPS",
        assiette: assietteCnaps,
        tauxSalarie: b.cnaps.salarie,
        salarie: pourcent(assietteCnaps, b.cnaps.salarie),
        tauxEmployeur: agricole ? b.cnaps.employeurAgricole : b.cnaps.employeur,
        employeur: pourcent(assietteCnaps, agricole ? b.cnaps.employeurAgricole : b.cnaps.employeur)
      },
      {
        code: "sanitaire",
        libelle: b.sanitaire.nom || "Organisme sanitaire",
        assiette: assietteSanitaire,
        tauxSalarie: b.sanitaire.salarie,
        salarie: pourcent(assietteSanitaire, b.sanitaire.salarie),
        tauxEmployeur: b.sanitaire.employeur,
        employeur: pourcent(assietteSanitaire, b.sanitaire.employeur)
      }
    ];
    (b.autresChargesPatronales || []).forEach(function (c) {
      verifierTaux(c.taux, c.libelle);
      var assiette = c.plafonne ? Math.min(baseCotisable, plafond) : baseCotisable;
      cotisations.push({ code: c.code || c.libelle, libelle: c.libelle, assiette: assiette, tauxSalarie: 0, salarie: 0, tauxEmployeur: c.taux, employeur: pourcent(assiette, c.taux) });
    });

    var cotisationsSalarie = 0;
    var chargesEmployeur = 0;
    cotisations.forEach(function (c) {
      cotisationsSalarie += c.salarie;
      chargesEmployeur += c.employeur;
    });

    var imposable = gainsImposables - cotisationsSalarie;
    var irsa = brut === 0 ? calculerIrsa(0, 0, b) : calculerIrsa(imposable, salarie.personnesACharge, b);

    var totalRetenues = retenues.reduce(function (t, r) { return t + r.montant; }, 0);
    var net = brut - cotisationsSalarie - irsa.irsa;
    var netAPayer = net - totalRetenues;

    return {
      periode: periode,
      libellePeriode: libellePeriode(periode),
      bareme: { id: b.id, libelle: b.libelle },
      salarie: {
        matricule: String(salarie.matricule || ""),
        nom: String(salarie.nom || ""),
        prenoms: String(salarie.prenoms || ""),
        fonction: String(salarie.fonction || ""),
        categorie: String(salarie.categorie || ""),
        numeroCnaps: String(salarie.numeroCnaps || ""),
        dateEmbauche: String(salarie.dateEmbauche || ""),
        personnesACharge: irsa.personnesACharge,
        regimeCnaps: agricole ? "agricole" : "general"
      },
      gains: gains,
      brut: brut,
      baseCotisable: baseCotisable,
      plafond: plafond,
      cotisations: cotisations,
      cotisationsSalarie: cotisationsSalarie,
      irsa: irsa,
      net: net,
      retenues: retenues,
      totalRetenues: totalRetenues,
      netAPayer: netAPayer,
      chargesEmployeur: chargesEmployeur,
      coutEmployeur: brut + chargesEmployeur,
      alertes: alertes(salaireBase, netAPayer, b, periode)
    };
  }

  function alertes(salaireBase, netAPayer, b, periode) {
    var liste = [];
    var sme = smePour(b, periode);
    if (salaireBase > 0 && salaireBase < sme) liste.push("Salaire de base inférieur au SME (" + formaterAriary(sme) + ") : vérifiez la catégorie et le temps de travail.");
    if (netAPayer < 0) liste.push("Le net à payer est négatif : les retenues dépassent le salaire net.");
    return liste;
  }

  /**
   * Salaire brut nécessaire pour obtenir un net donné (sans élément variable
   * ni retenue) : recherche par dichotomie, au plus petit brut qui y parvient.
   */
  function brutPourNet(netVoulu, options) {
    var o = options || {};
    var cible = lireMontant(netVoulu, "net voulu");
    var periode = o.periode || "2026-12";
    var personnes = o.personnesACharge || 0;
    var netDe = function (brut) {
      return calculerBulletin({ salaireBase: brut, personnesACharge: personnes, regimeCnaps: o.regimeCnaps }, { periode: periode, bareme: o.bareme }).net;
    };
    var bas = cible;
    var haut = Math.max(cible * 2, 1000);
    while (netDe(haut) < cible) {
      haut *= 2;
      if (haut > MONTANT_MAX) throw erreur("Net voulu trop grand.");
    }
    while (bas < haut) {
      var milieu = Math.floor((bas + haut) / 2);
      if (netDe(milieu) >= cible) haut = milieu; else bas = milieu + 1;
    }
    return { brut: bas, net: netDe(bas) };
  }

  // ---------------------------------------------------------------------------
  // Paie du mois et états
  // ---------------------------------------------------------------------------

  function nomComplet(s) {
    return [s.nom, s.prenoms].filter(Boolean).join(" ").trim() || s.matricule || "salarié";
  }

  /**
   * Calcule la paie de tous les salariés d'un mois.
   * @param salaries liste de salariés (voir calculerBulletin)
   * @param options { periode, bareme, variables: { [matricule]: {...} }, majoration1, majoration2 }
   */
  function calculerPaie(salaries, options) {
    if (!Array.isArray(salaries)) throw erreur("La liste des salariés est manquante.");
    var o = options || {};
    var b = obtenirBareme(o.bareme);
    var variables = o.variables || {};
    var vus = {};
    var bulletins = salaries.map(function (s, i) {
      var m = String(s.matricule || "").trim();
      if (m) {
        if (vus[m]) throw erreur("Le matricule « " + m + " » est utilisé deux fois.");
        vus[m] = true;
      }
      try {
        return calculerBulletin(s, {
          periode: o.periode, bareme: b, variables: m ? variables[m] : undefined,
          majoration1: o.majoration1, majoration2: o.majoration2, heuresMensuelles: o.heuresMensuelles
        });
      } catch (e) {
        e.message = "Salarié " + (i + 1) + " (" + nomComplet(s) + ") : " + e.message;
        throw e;
      }
    });
    return { periode: lirePeriode(o.periode), libellePeriode: libellePeriode(o.periode), bareme: { id: b.id, libelle: b.libelle }, bulletins: bulletins, totaux: totaliser(bulletins) };
  }

  function totaliser(bulletins) {
    var t = {
      effectif: bulletins.length, brut: 0, baseCotisable: 0,
      cnapsAssiette: 0, cnapsSalarie: 0, cnapsEmployeur: 0,
      sanitaireAssiette: 0, sanitaireSalarie: 0, sanitaireEmployeur: 0,
      autresChargesEmployeur: 0, irsa: 0, net: 0, retenues: 0, netAPayer: 0, chargesEmployeur: 0, coutEmployeur: 0
    };
    bulletins.forEach(function (bu) {
      t.brut += bu.brut;
      t.baseCotisable += bu.baseCotisable;
      bu.cotisations.forEach(function (c) {
        if (c.code === "cnaps") { t.cnapsAssiette += c.assiette; t.cnapsSalarie += c.salarie; t.cnapsEmployeur += c.employeur; }
        else if (c.code === "sanitaire") { t.sanitaireAssiette += c.assiette; t.sanitaireSalarie += c.salarie; t.sanitaireEmployeur += c.employeur; }
        else t.autresChargesEmployeur += c.employeur;
      });
      t.irsa += bu.irsa.irsa;
      t.net += bu.net;
      t.retenues += bu.totalRetenues;
      t.netAPayer += bu.netAPayer;
      t.chargesEmployeur += bu.chargesEmployeur;
      t.coutEmployeur += bu.coutEmployeur;
    });
    t.cnapsTotal = t.cnapsSalarie + t.cnapsEmployeur;
    t.sanitaireTotal = t.sanitaireSalarie + t.sanitaireEmployeur;
    return t;
  }

  // ---------------------------------------------------------------------------
  // Exports CSV (séparateur « ; » pour Excel en français)
  // ---------------------------------------------------------------------------

  function celluleCSV(v) {
    var s = v === null || v === undefined ? "" : String(v);
    // Évite qu'Excel interprète un texte comme une formule.
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function versCSV(lignes) {
    return "\ufeff" + lignes.map(function (l) { return l.map(celluleCSV).join(";"); }).join("\r\n") + "\r\n";
  }

  /** Livre de paie : une ligne par salarié, puis les totaux. */
  function livreDePaieCSV(paie) {
    var lignes = [["Matricule", "Nom", "Prénoms", "Fonction", "Salaire de base", "Brut", "CNaPS salarié", "Sanitaire salarié", "Base IRSA arrondie", "Personnes à charge", "IRSA", "Net", "Retenues", "Net à payer", "CNaPS employeur", "Sanitaire employeur", "Autres charges employeur", "Coût employeur"]];
    paie.bulletins.forEach(function (b) {
      var c = trouverCotisations(b);
      lignes.push([b.salarie.matricule, b.salarie.nom, b.salarie.prenoms, b.salarie.fonction, b.gains[0].montant, b.brut, c.cnaps.salarie, c.sanitaire.salarie, b.irsa.baseArrondie, b.irsa.personnesACharge, b.irsa.irsa, b.net, b.totalRetenues, b.netAPayer, c.cnaps.employeur, c.sanitaire.employeur, c.autres, b.coutEmployeur]);
    });
    var t = paie.totaux;
    lignes.push(["TOTAL", "", "", "", "", t.brut, t.cnapsSalarie, t.sanitaireSalarie, "", "", t.irsa, t.net, t.retenues, t.netAPayer, t.cnapsEmployeur, t.sanitaireEmployeur, t.autresChargesEmployeur, t.coutEmployeur]);
    return versCSV(lignes);
  }

  function trouverCotisations(b) {
    var r = { cnaps: { assiette: 0, salarie: 0, employeur: 0 }, sanitaire: { assiette: 0, salarie: 0, employeur: 0 }, autres: 0 };
    b.cotisations.forEach(function (c) {
      if (c.code === "cnaps") r.cnaps = c;
      else if (c.code === "sanitaire") r.sanitaire = c;
      else r.autres += c.employeur;
    });
    return r;
  }

  /** Récapitulatif des cotisations d'un organisme : "cnaps" ou "sanitaire". */
  function etatCotisationsCSV(paie, code) {
    if (code !== "cnaps" && code !== "sanitaire") throw erreur("Organisme inconnu : « " + code + " » (cnaps ou sanitaire).");
    var lignes = [["Matricule", "Nom et prénoms", code === "cnaps" ? "N° CNaPS" : "Catégorie", "Salaire brut", "Assiette plafonnée", "Part salarié", "Part employeur", "Total"]];
    var ts = 0, te = 0, ta = 0, tb = 0;
    paie.bulletins.forEach(function (b) {
      var c = trouverCotisations(b)[code];
      lignes.push([b.salarie.matricule, nomComplet(b.salarie), code === "cnaps" ? b.salarie.numeroCnaps : b.salarie.categorie, b.brut, c.assiette, c.salarie, c.employeur, c.salarie + c.employeur]);
      tb += b.brut; ta += c.assiette; ts += c.salarie; te += c.employeur;
    });
    lignes.push(["TOTAL", "", "", tb, ta, ts, te, ts + te]);
    return versCSV(lignes);
  }

  /** État IRSA du mois : base, impôt brut, réduction et IRSA retenu par salarié. */
  function etatIrsaCSV(paie) {
    var lignes = [["Matricule", "Nom et prénoms", "Salaire brut", "Base imposable arrondie", "Impôt brut", "Personnes à charge", "Réduction", "Minimum appliqué", "IRSA retenu"]];
    var t = 0;
    paie.bulletins.forEach(function (b) {
      lignes.push([b.salarie.matricule, nomComplet(b.salarie), b.brut, b.irsa.baseArrondie, b.irsa.impotBrut, b.irsa.personnesACharge, b.irsa.reduction, b.irsa.minimumApplique ? "oui" : "non", b.irsa.irsa]);
      t += b.irsa.irsa;
    });
    lignes.push(["TOTAL", "", "", "", "", "", "", "", t]);
    return versCSV(lignes);
  }

  // ---------------------------------------------------------------------------
  // Import CSV des salariés
  // ---------------------------------------------------------------------------

  /** Découpe un texte CSV (séparateur « ; » ou « , », guillemets acceptés). */
  function lireCSV(texte) {
    var t = String(texte).replace(/^\ufeff/, "");
    var premiere = t.split(/\r?\n/)[0] || "";
    var sep = (premiere.match(/;/g) || []).length >= (premiere.match(/,/g) || []).length ? ";" : ",";
    var lignes = [];
    var ligne = [];
    var cellule = "";
    var guillemets = false;
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (guillemets) {
        if (ch === '"') {
          if (t[i + 1] === '"') { cellule += '"'; i++; } else guillemets = false;
        } else cellule += ch;
      } else if (ch === '"') {
        guillemets = true;
      } else if (ch === sep) {
        ligne.push(cellule); cellule = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && t[i + 1] === "\n") i++;
        ligne.push(cellule); cellule = "";
        lignes.push(ligne); ligne = [];
      } else cellule += ch;
    }
    if (cellule !== "" || ligne.length) { ligne.push(cellule); lignes.push(ligne); }
    return lignes.filter(function (l) { return l.some(function (c) { return c.trim() !== ""; }); });
  }

  function cle(texte) {
    return String(texte).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  }

  var COLONNES = {
    matricule: "matricule", nom: "nom", prenoms: "prenoms", prenom: "prenoms", fonction: "fonction", poste: "fonction",
    categorie: "categorie", numero_cnaps: "numeroCnaps", n_cnaps: "numeroCnaps", cnaps: "numeroCnaps",
    date_embauche: "dateEmbauche", salaire_base: "salaireBase", salaire_de_base: "salaireBase", salaire: "salaireBase",
    personnes_a_charge: "personnesACharge", enfants: "personnesACharge", regime_cnaps: "regimeCnaps",
    prime_imposable: "primeImposable", prime: "primeImposable", heures_sup_30: "heuresSup30", heures_sup_50: "heuresSup50",
    absence: "absence", indemnite_non_imposable: "indemniteNonImposable", avance: "avance"
  };
  var VARIABLES = ["primeImposable", "heuresSup30", "heuresSup50", "absence", "indemniteNonImposable", "avance"];

  /**
   * Lit un fichier CSV de salariés (une ligne d'en-tête). Colonnes reconnues :
   * matricule, nom, prenoms, fonction, categorie, numero_cnaps, date_embauche,
   * salaire_base, personnes_a_charge, regime_cnaps, et pour le mois :
   * prime_imposable, heures_sup_30, heures_sup_50, absence,
   * indemnite_non_imposable, avance.
   * Retourne { salaries, variables, colonnesIgnorees }.
   */
  function lireSalariesCSV(texte) {
    var lignes = lireCSV(texte);
    if (lignes.length < 2) throw erreur("Le fichier doit avoir une ligne d'en-tête et au moins un salarié.");
    var entetes = lignes[0].map(function (h) { return COLONNES[cle(h)] || null; });
    var ignorees = lignes[0].filter(function (h, i) { return !entetes[i] && h.trim(); });
    if (entetes.indexOf("salaireBase") < 0) throw erreur("Colonne « salaire_base » introuvable.");
    var salaries = [];
    var variables = {};
    lignes.slice(1).forEach(function (l, n) {
      var s = { elements: [], retenues: [] };
      var v = {};
      entetes.forEach(function (champ, i) {
        if (!champ) return;
        var val = (l[i] || "").trim();
        if (VARIABLES.indexOf(champ) >= 0) { if (val) v[champ] = val; }
        else s[champ] = val;
      });
      try {
        s.salaireBase = lireMontant(s.salaireBase, "salaire de base");
        s.personnesACharge = Math.floor(lireNombre(s.personnesACharge, "les personnes à charge"));
      } catch (e) {
        e.message = "Ligne " + (n + 2) + " : " + e.message;
        throw e;
      }
      s.regimeCnaps = cle(s.regimeCnaps || "") === "agricole" ? "agricole" : "general";
      if (!s.matricule) s.matricule = "S" + String(n + 1).padStart(3, "0");
      salaries.push(s);
      if (Object.keys(v).length) variables[s.matricule] = v;
    });
    return { salaries: salaries, variables: variables, colonnesIgnorees: ignorees };
  }

  // ---------------------------------------------------------------------------
  // Affichage
  // ---------------------------------------------------------------------------

  function grouper(n) {
    var signe = n < 0 ? "-" : "";
    return signe + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  }

  /** 438000 → "438 000 Ar" (espaces fines insécables). */
  function formaterAriary(n) {
    return grouper(Math.round(n)) + "\u00a0Ar";
  }

  /** 8.5 → "8,5" */
  function formaterNombre(n) {
    return String(Math.round(n * 100) / 100).replace(".", ",");
  }

  return {
    VERSION: VERSION,
    MONTANT_MAX: MONTANT_MAX,
    HEURES_MENSUELLES: HEURES_MENSUELLES,
    BAREMES: BAREMES,
    obtenirBareme: obtenirBareme,
    verifierBareme: verifierBareme,
    smePour: smePour,
    plafondCotisations: plafondCotisations,
    calculerIrsa: calculerIrsa,
    tauxHoraire: tauxHoraire,
    heuresSupplementaires: heuresSupplementaires,
    elementsDuMois: elementsDuMois,
    calculerBulletin: calculerBulletin,
    brutPourNet: brutPourNet,
    calculerPaie: calculerPaie,
    livreDePaieCSV: livreDePaieCSV,
    etatCotisationsCSV: etatCotisationsCSV,
    etatIrsaCSV: etatIrsaCSV,
    lireCSV: lireCSV,
    lireSalariesCSV: lireSalariesCSV,
    lireMontant: lireMontant,
    lirePeriode: lirePeriode,
    libellePeriode: libellePeriode,
    formaterAriary: formaterAriary,
    formaterNombre: formaterNombre,
    nomComplet: nomComplet
  };
});

/* Page web de paie-ariary : saisie, calculs, bulletins et états. Licence MIT. */
(function () {
  "use strict";

  var P = window.PaieAriary;
  var L = window.AriaryLettres;
  var CLE = "paie-ariary/v1";
  var A = P.formaterAriary;
  var $ = function (id) { return document.getElementById(id); };

  // ---------------------------------------------------------------------------
  // État et sauvegarde dans le navigateur
  // ---------------------------------------------------------------------------

  function moisEnCours() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }

  function etatVide() {
    return {
      entreprise: {},
      salaries: [],
      variables: {},
      periode: moisEnCours(),
      majoration1: 30,
      majoration2: 50,
      bareme: P.obtenirBareme(baremePourAnnee(moisEnCours().slice(0, 4)))
    };
  }

  function baremePourAnnee(annee) {
    var ids = Object.keys(P.BAREMES).sort();
    if (P.BAREMES[annee]) return annee;
    return annee < ids[0] ? ids[0] : ids[ids.length - 1];
  }

  function charger() {
    try {
      var texte = localStorage.getItem(CLE);
      if (texte) {
        var e = JSON.parse(texte);
        var base = etatVide();
        for (var k in base) if (e[k] === undefined) e[k] = base[k];
        P.verifierBareme(e.bareme);
        return e;
      }
    } catch (err) { /* données illisibles : on repart de zéro */ }
    return etatVide();
  }

  var etat = charger();

  function sauver() {
    try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch (err) { /* stockage indisponible (navigation privée) */ }
  }

  // ---------------------------------------------------------------------------
  // Outils d'affichage
  // ---------------------------------------------------------------------------

  function el(balise, attributs, enfants) {
    var n = document.createElement(balise);
    if (attributs) for (var k in attributs) {
      if (k === "texte") n.textContent = attributs[k];
      else if (k === "classe") n.className = attributs[k];
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), attributs[k]);
      else if (attributs[k] !== undefined && attributs[k] !== null && attributs[k] !== false) n.setAttribute(k, attributs[k]);
    }
    (enfants || []).forEach(function (c) { if (c !== null && c !== undefined) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }

  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function chiffre(libelle, valeur) {
    return el("div", { classe: "chiffre" }, [el("div", { classe: "valeur", texte: valeur }), el("div", { classe: "libelle", texte: libelle })]);
  }

  function tableau(table, entetes, lignes, pied) {
    vider(table);
    table.appendChild(el("thead", null, [el("tr", null, entetes.map(function (h, i) { return el("th", { classe: i === 0 ? "gauche" : "", texte: h }); }))]));
    table.appendChild(el("tbody", null, lignes.map(function (l) {
      return el("tr", null, l.map(function (c, i) { return el("td", { classe: i === 0 ? "gauche" : "", texte: String(c) }); }));
    })));
    if (pied) table.appendChild(el("tfoot", null, [el("tr", null, pied.map(function (c) { return el("td", { texte: String(c) }); }))]));
  }

  function telecharger(nom, contenu, type) {
    var url = URL.createObjectURL(new Blob([contenu], { type: type || "text/csv;charset=utf-8" }));
    var a = el("a", { href: url, download: nom });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  // ---------------------------------------------------------------------------
  // Onglets
  // ---------------------------------------------------------------------------

  var onglets = document.querySelectorAll('[role="tab"]');
  function ouvrir(nom) {
    onglets.forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.onglet === nom)); });
    document.querySelectorAll('[role="tabpanel"]').forEach(function (s) { s.hidden = s.id !== nom; });
    if (nom === "mois" || nom === "bulletins" || nom === "etats") afficherMois();
    if (nom === "salaries") afficherSalaries();
    if (nom === "bareme") afficherBareme();
  }
  onglets.forEach(function (b) { b.addEventListener("click", function () { ouvrir(b.dataset.onglet); }); });

  // ---------------------------------------------------------------------------
  // 1. Calcul rapide
  // ---------------------------------------------------------------------------

  $("c-periode").value = etat.periode;

  function lignesBulletin(b) {
    var l = [];
    b.gains.forEach(function (g) { l.push([g.libelle + (g.cotisable ? "" : " (non cotisable)"), A(g.montant)]); });
    l.push(["Salaire brut", A(b.brut)]);
    b.cotisations.forEach(function (c) {
      if (c.salarie) l.push([c.libelle + " salarié (" + P.formaterNombre(c.tauxSalarie) + " %)", "− " + A(c.salarie)]);
    });
    var note = [];
    if (b.irsa.reduction) note.push("réduction " + A(b.irsa.reduction));
    if (b.irsa.minimumApplique) note.push("minimum de perception");
    l.push(["IRSA (base " + A(b.irsa.baseArrondie) + (note.length ? ", " + note.join(", ") : "") + ")", "− " + A(b.irsa.irsa)]);
    l.push(["Salaire net", A(b.net)]);
    b.retenues.forEach(function (r) { l.push([r.libelle, "− " + A(r.montant)]); });
    return l;
  }

  function calculRapide() {
    var sortie = $("c-resultat");
    $("c-erreur").textContent = "";
    vider(sortie);
    var sens = $("c-sens").value;
    $("c-montant-libelle").textContent = sens === "brut" ? "Salaire brut mensuel" : "Net voulu chaque mois";
    try {
      var periode = $("c-periode").value || moisEnCours();
      var options = { periode: periode, bareme: etat.bareme };
      var salarie = { personnesACharge: $("c-personnes").value || 0, regimeCnaps: $("c-regime").value };
      if (sens === "net") {
        var r = P.brutPourNet($("c-montant").value, { periode: periode, bareme: etat.bareme, personnesACharge: Number($("c-personnes").value || 0), regimeCnaps: salarie.regimeCnaps });
        salarie.salaireBase = r.brut;
      } else {
        salarie.salaireBase = $("c-montant").value;
      }
      var b = P.calculerBulletin(salarie, options);
      sortie.appendChild(el("div", { classe: "chiffres" }, [
        chiffre(sens === "net" ? "Salaire brut à prévoir" : "Salaire brut", A(b.brut)),
        chiffre("Net à payer", A(b.netAPayer)),
        chiffre("Charges patronales", A(b.chargesEmployeur)),
        chiffre("Coût total pour l'employeur", A(b.coutEmployeur))
      ]));
      var t = el("table");
      tableau(t, ["Détail", "Montant"], lignesBulletin(b));
      sortie.appendChild(el("div", { classe: "table-defile", style: "margin-top:12px" }, [t]));
      var pat = el("table");
      tableau(pat, ["Charges patronales", "Montant"], b.cotisations.map(function (c) {
        return [c.libelle + " (" + P.formaterNombre(c.tauxEmployeur) + " % de " + A(c.assiette) + ")", A(c.employeur)];
      }));
      sortie.appendChild(el("div", { classe: "table-defile", style: "margin-top:12px" }, [pat]));
      b.alertes.forEach(function (a) { sortie.appendChild(el("p", { classe: "alerte", texte: a })); });
      sortie.appendChild(el("p", { classe: "note", texte: "Barème : " + b.bareme.libelle + ". Plafond des cotisations : " + A(b.plafond) + " par mois." }));
    } catch (err) {
      $("c-erreur").textContent = err.message;
    }
  }
  ["c-sens", "c-montant", "c-personnes", "c-periode", "c-regime"].forEach(function (id) { $(id).addEventListener("input", calculRapide); });

  // ---------------------------------------------------------------------------
  // 2. Entreprise
  // ---------------------------------------------------------------------------

  document.querySelectorAll("#form-entreprise [data-champ]").forEach(function (champ) {
    champ.value = etat.entreprise[champ.dataset.champ] || "";
    champ.addEventListener("input", function () { etat.entreprise[champ.dataset.champ] = champ.value; sauver(); });
  });

  // ---------------------------------------------------------------------------
  // 3. Salariés
  // ---------------------------------------------------------------------------

  var CHAMPS_SALARIE = [
    ["matricule", "Matricule"], ["nom", "Nom"], ["prenoms", "Prénoms"], ["fonction", "Fonction"],
    ["categorie", "Catégorie professionnelle"], ["numeroCnaps", "N° CNaPS"], ["dateEmbauche", "Date d'embauche", "date"],
    ["salaireBase", "Salaire de base mensuel (Ar)"], ["personnesACharge", "Personnes à charge", "number"]
  ];

  function nouveauMatricule() {
    var n = etat.salaries.length + 1;
    var pris = {};
    etat.salaries.forEach(function (s) { pris[s.matricule] = true; });
    while (pris["M" + String(n).padStart(3, "0")]) n++;
    return "M" + String(n).padStart(3, "0");
  }

  function afficherSalaries() {
    var liste = $("s-liste");
    vider(liste);
    if (!etat.salaries.length) {
      liste.appendChild(el("p", { classe: "note", texte: "Aucun salarié pour l'instant. Ajoutez-en un, importez un fichier CSV ou chargez l'exemple." }));
      return;
    }
    etat.salaries.forEach(function (s, index) {
      var carte = el("div", { classe: "salarie" });
      carte.appendChild(el("div", { classe: "entete" }, [
        el("strong", { texte: P.nomComplet(s) }),
        el("button", { classe: "bouton supprimer", type: "button", texte: "Retirer", onclick: function () {
          if (!confirm("Retirer " + P.nomComplet(s) + " de la liste ?")) return;
          etat.salaries.splice(index, 1);
          sauver();
          afficherSalaries();
        } })
      ]));
      var grille = el("div", { classe: "grille" });
      CHAMPS_SALARIE.forEach(function (c) {
        var id = "s" + index + "-" + c[0];
        var champ = el("input", { id: id, type: c[2] || "text", value: s[c[0]] === undefined ? "" : String(s[c[0]]) });
        if (c[2] === "number") { champ.min = "0"; champ.step = "1"; }
        if (c[0] === "salaireBase") champ.setAttribute("inputmode", "numeric");
        champ.addEventListener("input", function () {
          s[c[0]] = c[0] === "personnesACharge" ? Number(champ.value || 0) : champ.value;
          sauver();
          if (c[0] === "nom" || c[0] === "prenoms") carte.querySelector("strong").textContent = P.nomComplet(s);
        });
        grille.appendChild(el("div", null, [el("label", { for: id, texte: c[1] }), champ]));
      });
      var regime = el("select", { id: "s" + index + "-regime" }, [
        el("option", { value: "general", texte: "Général" }), el("option", { value: "agricole", texte: "Agricole" })
      ]);
      regime.value = s.regimeCnaps === "agricole" ? "agricole" : "general";
      regime.addEventListener("change", function () { s.regimeCnaps = regime.value; sauver(); });
      grille.appendChild(el("div", null, [el("label", { for: regime.id, texte: "Régime CNaPS" }), regime]));
      carte.appendChild(grille);
      carte.appendChild(editeurElements(s));
      liste.appendChild(carte);
    });
  }

  function editeurElements(s) {
    s.elements = s.elements || [];
    var bloc = el("div", { classe: "elements-fixes" });
    var table = el("table");
    function redessiner() {
      vider(table);
      table.appendChild(el("thead", null, [el("tr", null, [
        el("th", { classe: "gauche", texte: "Élément fixe chaque mois" }), el("th", { texte: "Montant (Ar)" }),
        el("th", { texte: "Cotisable" }), el("th", { texte: "Imposable" }), el("th")
      ])]));
      var corps = el("tbody");
      s.elements.forEach(function (e, i) {
        var lib = el("input", { type: "text", value: e.libelle || "", "aria-label": "Libellé" });
        lib.addEventListener("input", function () { e.libelle = lib.value; sauver(); });
        var mt = el("input", { value: String(e.montant || ""), inputmode: "numeric", "aria-label": "Montant" });
        mt.addEventListener("input", function () { e.montant = mt.value; sauver(); });
        var co = el("input", { type: "checkbox", "aria-label": "Cotisable" });
        co.checked = e.cotisable !== false;
        co.addEventListener("change", function () { e.cotisable = co.checked; sauver(); });
        var im = el("input", { type: "checkbox", "aria-label": "Imposable" });
        im.checked = e.imposable !== false;
        im.addEventListener("change", function () { e.imposable = im.checked; sauver(); });
        corps.appendChild(el("tr", null, [
          el("td", null, [lib]), el("td", null, [mt]), el("td", null, [co]), el("td", null, [im]),
          el("td", null, [el("button", { classe: "bouton supprimer", type: "button", texte: "×", "aria-label": "Retirer cet élément", onclick: function () { s.elements.splice(i, 1); sauver(); redessiner(); } })])
        ]));
      });
      table.appendChild(corps);
    }
    redessiner();
    bloc.appendChild(el("div", { classe: "table-defile", style: "margin-top:10px" }, [table]));
    bloc.appendChild(el("button", { classe: "bouton", type: "button", texte: "Ajouter un élément fixe", style: "margin-top:8px", onclick: function () {
      s.elements.push({ libelle: "", montant: "", cotisable: true, imposable: true });
      sauver();
      redessiner();
    } }));
    return bloc;
  }

  $("s-ajouter").addEventListener("click", function () {
    etat.salaries.push({ matricule: nouveauMatricule(), nom: "", prenoms: "", salaireBase: "", personnesACharge: 0, regimeCnaps: "general", elements: [], retenues: [] });
    sauver();
    afficherSalaries();
    var champs = $("s-liste").querySelectorAll('input[id$="-nom"]');
    if (champs.length) champs[champs.length - 1].focus();
  });

  var MODELE_CSV = "matricule;nom;prenoms;fonction;categorie;numero_cnaps;date_embauche;salaire_base;personnes_a_charge;regime_cnaps;prime_imposable;heures_sup_30;heures_sup_50;absence;indemnite_non_imposable;avance\r\n" +
    "M001;RAKOTO;Jean;Comptable;HM2;;2024-01-15;800000;2;general;;;;;;\r\n";

  $("s-modele").addEventListener("click", function () { telecharger("modele-salaries.csv", "\ufeff" + MODELE_CSV); });

  function importerTexte(texte, remplacer) {
    var r = P.lireSalariesCSV(texte);
    var parMatricule = {};
    etat.salaries.forEach(function (s, i) { parMatricule[s.matricule] = i; });
    var ajoutes = 0, maj = 0;
    r.salaries.forEach(function (s) {
      if (!remplacer && parMatricule[s.matricule] !== undefined) {
        var ancien = etat.salaries[parMatricule[s.matricule]];
        s.elements = ancien.elements || [];
        etat.salaries[parMatricule[s.matricule]] = s;
        maj++;
      } else {
        etat.salaries.push(s);
        ajoutes++;
      }
    });
    if (Object.keys(r.variables).length) {
      var p = etat.periode;
      etat.variables[p] = etat.variables[p] || {};
      for (var m in r.variables) etat.variables[p][m] = r.variables[m];
    }
    sauver();
    afficherSalaries();
    var msg = ajoutes + " salarié(s) ajouté(s), " + maj + " mis à jour.";
    if (Object.keys(r.variables).length) msg += " Éléments du mois rangés dans " + P.libellePeriode(etat.periode) + ".";
    if (r.colonnesIgnorees.length) msg += " Colonnes ignorées : " + r.colonnesIgnorees.join(", ") + ".";
    $("s-message").textContent = msg;
  }

  $("s-import").addEventListener("change", function () {
    var f = this.files[0];
    if (!f) return;
    var lecteur = new FileReader();
    lecteur.onload = function () {
      try { importerTexte(String(lecteur.result), false); } catch (err) { $("s-message").textContent = "Import impossible : " + err.message; }
    };
    lecteur.readAsText(f, "utf-8");
    this.value = "";
  });

  var EXEMPLE_CSV = "matricule;nom;prenoms;fonction;categorie;numero_cnaps;date_embauche;salaire_base;personnes_a_charge;prime_imposable;heures_sup_30;indemnite_non_imposable;avance\n" +
    "M001;RAKOTOARISOA;Hery;Comptable;HM2;111111111;2022-03-01;1200000;2;100000;;50000;\n" +
    "M002;RAZAFINDRABE;Voahangy;Assistante de direction;OS3;222222222;2023-09-15;650000;1;;8;30000;100000\n" +
    "M003;RANDRIAMANANA;Tiana;Magasinier;OS2;333333333;2024-01-08;420000;3;;;;\n" +
    "M004;RASOANAIVO;Lova;Gardien;M1;444444444;2025-06-01;315000;0;;;;\n";

  $("s-exemple").addEventListener("click", function () {
    if (etat.salaries.length && !confirm("Ajouter les 4 salariés fictifs de l'exemple à votre liste ?")) return;
    if (!etat.entreprise.nom) {
      etat.entreprise = { nom: "SOCIÉTÉ EXEMPLE SARL", adresse: "Lot II A 00, Antananarivo", nif: "0000000000", stat: "00000 00 0000 0 00000", numeroCnaps: "000000", paiement: "Virement" };
      document.querySelectorAll("#form-entreprise [data-champ]").forEach(function (c) { c.value = etat.entreprise[c.dataset.champ] || ""; });
    }
    importerTexte(EXEMPLE_CSV, false);
  });

  $("s-sauver").addEventListener("click", function () {
    telecharger("paie-ariary-sauvegarde-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(etat, null, 2), "application/json");
  });

  $("s-restaurer").addEventListener("change", function () {
    var f = this.files[0];
    if (!f) return;
    var lecteur = new FileReader();
    lecteur.onload = function () {
      try {
        var e = JSON.parse(String(lecteur.result));
        if (!e || !Array.isArray(e.salaries)) throw new Error("ce fichier n'est pas une sauvegarde de paie-ariary.");
        if (e.bareme) P.verifierBareme(e.bareme);
        if (!confirm("Remplacer toutes les données actuelles par cette copie ?")) return;
        var base = etatVide();
        for (var k in base) if (e[k] === undefined) e[k] = base[k];
        etat = e;
        sauver();
        location.reload();
      } catch (err) { $("s-message").textContent = "Restauration impossible : " + err.message; }
    };
    lecteur.readAsText(f, "utf-8");
    this.value = "";
  });

  $("s-vider").addEventListener("click", function () {
    if (!confirm("Effacer l'entreprise, les salariés et toutes les paies de ce navigateur ? Pensez à enregistrer une copie avant.")) return;
    etat = etatVide();
    sauver();
    location.reload();
  });

  // ---------------------------------------------------------------------------
  // 4. Paie du mois
  // ---------------------------------------------------------------------------

  var CHAMPS_MOIS = ["primeImposable", "heuresSup30", "heuresSup50", "absence", "indemniteNonImposable", "avance"];
  var paieCourante = null;

  $("m-periode").value = etat.periode;
  $("m-maj1").value = etat.majoration1;
  $("m-maj2").value = etat.majoration2;

  $("m-periode").addEventListener("change", function () {
    if (!this.value) return;
    etat.periode = this.value;
    var annee = this.value.slice(0, 4);
    if (etat.bareme.id && etat.bareme.id !== annee && P.BAREMES[annee] && !etat.baremeModifie) {
      etat.bareme = P.obtenirBareme(annee);
    }
    sauver();
    afficherMois();
  });
  ["m-maj1", "m-maj2"].forEach(function (id, i) {
    $(id).addEventListener("input", function () {
      etat[i ? "majoration2" : "majoration1"] = Number(this.value || 0);
      sauver();
      recalculer();
    });
  });

  function variablesDuMois() {
    etat.variables[etat.periode] = etat.variables[etat.periode] || {};
    return etat.variables[etat.periode];
  }

  function afficherMois() {
    var corps = $("m-lignes");
    vider(corps);
    var vars = variablesDuMois();
    if (!etat.salaries.length) {
      corps.appendChild(el("tr", null, [el("td", { colspan: "8", texte: "Ajoutez d'abord vos salariés dans l'onglet « Salariés »." })]));
    }
    etat.salaries.forEach(function (s) {
      var v = vars[s.matricule] = vars[s.matricule] || {};
      var cellules = [el("td", { texte: P.nomComplet(s) })];
      CHAMPS_MOIS.forEach(function (c) {
        var champ = el("input", { value: v[c] === undefined ? "" : String(v[c]), inputmode: "decimal", "aria-label": c + " " + P.nomComplet(s) });
        champ.addEventListener("input", function () { v[c] = champ.value; sauver(); recalculer(); });
        cellules.push(el("td", null, [champ]));
      });
      cellules.push(el("td", { "data-net": s.matricule }));
      corps.appendChild(el("tr", null, cellules));
    });
    recalculer();
  }

  function recalculer() {
    $("m-erreur").textContent = "";
    vider($("m-alertes"));
    vider($("m-totaux"));
    paieCourante = null;
    if (!etat.salaries.length) { afficherBulletins(); afficherEtats(); return; }
    try {
      paieCourante = P.calculerPaie(etat.salaries, {
        periode: etat.periode, bareme: etat.bareme, variables: variablesDuMois(),
        majoration1: etat.majoration1, majoration2: etat.majoration2
      });
      paieCourante.bulletins.forEach(function (b) {
        var cellule = document.querySelector('[data-net="' + CSS.escape(b.salarie.matricule) + '"]');
        if (cellule) cellule.textContent = A(b.netAPayer);
        b.alertes.forEach(function (a) { $("m-alertes").appendChild(el("p", { classe: "alerte", texte: P.nomComplet(b.salarie) + " : " + a })); });
      });
      var t = paieCourante.totaux;
      [["Salaires bruts", t.brut], ["Net à payer", t.netAPayer], ["IRSA à verser", t.irsa], ["CNaPS à verser", t.cnapsTotal],
        [etat.bareme.sanitaire.nom + " à verser", t.sanitaireTotal], ["Coût total employeur", t.coutEmployeur]].forEach(function (c) {
        $("m-totaux").appendChild(chiffre(c[0], A(c[1])));
      });
    } catch (err) {
      $("m-erreur").textContent = err.message;
    }
    afficherBulletins();
    afficherEtats();
  }

  // ---------------------------------------------------------------------------
  // 5. Bulletins
  // ---------------------------------------------------------------------------

  function bulletinHTML(b) {
    var e = etat.entreprise;
    var s = b.salarie;
    var d = el("div", { classe: "bulletin" });
    var gauche = el("div", { classe: "boite" }, [
      el("p", { classe: "entreprise", texte: e.nom || "Entreprise" }),
      e.adresse ? el("p", { texte: e.adresse }) : null,
      e.nif ? el("p", { texte: "NIF : " + e.nif }) : null,
      e.stat ? el("p", { texte: "STAT : " + e.stat }) : null,
      e.numeroCnaps ? el("p", { texte: "N° employeur CNaPS : " + e.numeroCnaps }) : null,
      e.numeroSanitaire ? el("p", { texte: "N° " + etat.bareme.sanitaire.nom + " : " + e.numeroSanitaire }) : null
    ]);
    var droite = el("div", { classe: "boite" }, [
      el("p", { classe: "entreprise", texte: P.nomComplet(s) }),
      el("p", { texte: "Matricule : " + s.matricule }),
      s.fonction ? el("p", { texte: "Fonction : " + s.fonction }) : null,
      s.categorie ? el("p", { texte: "Catégorie : " + s.categorie }) : null,
      s.numeroCnaps ? el("p", { texte: "N° CNaPS : " + s.numeroCnaps }) : null,
      s.dateEmbauche ? el("p", { texte: "Date d'embauche : " + s.dateEmbauche.split("-").reverse().join("/") }) : null,
      el("p", { texte: "Personnes à charge : " + s.personnesACharge })
    ]);
    d.appendChild(el("h2", { texte: "BULLETIN DE PAIE — " + b.libellePeriode.toUpperCase() }));
    d.appendChild(el("div", { classe: "haut" }, [gauche, droite]));

    var t = el("table");
    t.appendChild(el("thead", null, [el("tr", null, ["Désignation", "Base", "Taux", "Gains", "Retenues", "Part employeur"].map(function (h) { return el("th", { texte: h }); }))]));
    var corps = el("tbody");
    function ligne(cells, classe) {
      corps.appendChild(el("tr", { classe: classe || "" }, cells.map(function (c, i) { return el("td", { classe: i === 0 ? "gauche" : "", texte: c === null || c === undefined ? "" : String(c) }); })));
    }
    var nombre = function (n) { return P.formaterAriary(n).replace(/\u00a0Ar$/, ""); };
    b.gains.forEach(function (g) {
      ligne([g.libelle + (!g.cotisable && !g.imposable ? " *" : ""), "", "", g.montant >= 0 ? nombre(g.montant) : "", g.montant < 0 ? nombre(-g.montant) : "", ""]);
    });
    ligne(["Salaire brut", "", "", nombre(b.brut), "", ""], "total");
    b.cotisations.forEach(function (c) {
      ligne([c.libelle, nombre(c.assiette), P.formaterNombre(c.tauxSalarie) + " % / " + P.formaterNombre(c.tauxEmployeur) + " %", "", c.salarie ? nombre(c.salarie) : "", nombre(c.employeur)]);
    });
    var noteIrsa = [];
    if (b.irsa.reduction) noteIrsa.push("réduction " + nombre(b.irsa.reduction));
    if (b.irsa.minimumApplique) noteIrsa.push("minimum");
    ligne(["IRSA" + (noteIrsa.length ? " (" + noteIrsa.join(", ") + ")" : ""), nombre(b.irsa.baseArrondie), "barème", "", nombre(b.irsa.irsa), ""]);
    ligne(["Salaire net", "", "", nombre(b.net), "", ""], "total");
    b.retenues.forEach(function (r) { ligne([r.libelle, "", "", "", nombre(r.montant), ""]); });
    ligne(["Total", "", "", nombre(b.brut), nombre(b.cotisationsSalarie + b.irsa.irsa + b.totalRetenues), nombre(b.chargesEmployeur)], "total");
    t.appendChild(corps);
    d.appendChild(t);

    var lettres = [];
    if (b.netAPayer >= 0 && L) {
      lettres.push(el("div", { texte: "Arrêté à la somme de : " + L.enLettres(b.netAPayer, { majuscule: "premiere" }) }));
      if ($("b-malagasy").checked) lettres.push(el("div", { texte: "En malgache : " + L.enLettres(b.netAPayer, { langue: "mg", majuscule: "premiere" }) }));
    }
    d.appendChild(el("div", { classe: "net" }, [
      el("div", null, [el("strong", { texte: "NET À PAYER" }), e.paiement ? el("div", { texte: "Paiement : " + e.paiement }) : null]),
      el("div", { classe: "montant", texte: A(b.netAPayer) })
    ]));
    d.appendChild(el("div", { classe: "lettres" }, lettres));
    d.appendChild(el("div", { classe: "pied", texte: "Coût total pour l'employeur : " + A(b.coutEmployeur) + ". " +
      (b.gains.some(function (g) { return !g.cotisable && !g.imposable; }) ? "* Élément ni cotisable ni imposable." : "") }));
    d.appendChild(el("div", { classe: "signatures" }, [el("div", { texte: "L'employeur" }), el("div", { texte: "Le salarié" })]));
    return d;
  }

  function afficherBulletins() {
    var choix = $("b-choix");
    var ancien = choix.value;
    vider(choix);
    var liste = $("b-liste");
    vider(liste);
    if (!paieCourante) {
      liste.appendChild(el("p", { classe: "note ecran", texte: "Aucun bulletin : ajoutez des salariés et vérifiez la paie du mois." }));
      return;
    }
    choix.appendChild(el("option", { value: "", texte: "Tous les salariés (" + paieCourante.bulletins.length + ")" }));
    paieCourante.bulletins.forEach(function (b) { choix.appendChild(el("option", { value: b.salarie.matricule, texte: P.nomComplet(b.salarie) })); });
    choix.value = ancien;
    if (choix.value !== ancien) choix.value = "";
    paieCourante.bulletins.forEach(function (b) {
      if (!choix.value || choix.value === b.salarie.matricule) liste.appendChild(bulletinHTML(b));
    });
  }
  $("b-choix").addEventListener("change", afficherBulletins);
  $("b-malagasy").addEventListener("change", afficherBulletins);

  function imprimer(section) {
    document.querySelectorAll('[role="tabpanel"]').forEach(function (s) { s.classList.toggle("imprimer", s.id === section); });
    window.print();
  }
  $("b-imprimer").addEventListener("click", function () { imprimer("bulletins"); });
  $("t-imprimer").addEventListener("click", function () { imprimer("etats"); });

  // ---------------------------------------------------------------------------
  // 6. États du mois
  // ---------------------------------------------------------------------------

  function afficherEtats() {
    var chiffres = $("t-chiffres");
    vider(chiffres);
    $("t-titre").textContent = "États du mois — " + P.libellePeriode(etat.periode);
    if (!paieCourante) {
      vider($("t-livre"));
      vider($("t-versements"));
      return;
    }
    var t = paieCourante.totaux;
    chiffres.appendChild(chiffre("Salariés", String(t.effectif)));
    chiffres.appendChild(chiffre("Salaires bruts", A(t.brut)));
    chiffres.appendChild(chiffre("Net à payer", A(t.netAPayer)));
    chiffres.appendChild(chiffre("Coût total employeur", A(t.coutEmployeur)));

    tableau($("t-livre"), ["Salarié", "Brut", "CNaPS", etat.bareme.sanitaire.nom, "IRSA", "Retenues", "Net à payer", "Charges patronales", "Coût"],
      paieCourante.bulletins.map(function (b) {
        return [P.nomComplet(b.salarie), A(b.brut), A(b.cotisations[0].salarie), A(b.cotisations[1].salarie), A(b.irsa.irsa), A(b.totalRetenues), A(b.netAPayer), A(b.chargesEmployeur), A(b.coutEmployeur)];
      }),
      ["Total", A(t.brut), A(t.cnapsSalarie), A(t.sanitaireSalarie), A(t.irsa), A(t.retenues), A(t.netAPayer), A(t.chargesEmployeur), A(t.coutEmployeur)]);

    var versements = [
      ["CNaPS", A(t.cnapsAssiette), A(t.cnapsSalarie), A(t.cnapsEmployeur), A(t.cnapsTotal)],
      [etat.bareme.sanitaire.nom, A(t.sanitaireAssiette), A(t.sanitaireSalarie), A(t.sanitaireEmployeur), A(t.sanitaireTotal)],
      ["IRSA (DGI)", "", A(t.irsa), "", A(t.irsa)]
    ];
    if (t.autresChargesEmployeur) versements.push(["Autres charges patronales", "", "", A(t.autresChargesEmployeur), A(t.autresChargesEmployeur)]);
    tableau($("t-versements"), ["Organisme", "Assiette", "Part salarié", "Part employeur", "À verser"], versements);
  }

  document.querySelectorAll("[data-export]").forEach(function (b) {
    b.addEventListener("click", function () {
      if (!paieCourante) return;
      var type = b.dataset.export;
      var contenu = type === "livre" ? P.livreDePaieCSV(paieCourante) : type === "irsa" ? P.etatIrsaCSV(paieCourante) : P.etatCotisationsCSV(paieCourante, type);
      var noms = { livre: "livre-de-paie", cnaps: "cnaps", sanitaire: "organisme-sanitaire", irsa: "irsa" };
      telecharger(noms[type] + "-" + etat.periode + ".csv", contenu);
    });
  });

  // ---------------------------------------------------------------------------
  // 7. Barème
  // ---------------------------------------------------------------------------

  function lire(chemin) { return chemin.split(".").reduce(function (o, k) { return o[k]; }, etat.bareme); }
  function ecrire(chemin, valeur) {
    var parties = chemin.split(".");
    var o = etat.bareme;
    for (var i = 0; i < parties.length - 1; i++) o = o[parties[i]];
    o[parties[parties.length - 1]] = valeur;
  }

  function lignesTexte(texte) {
    return texte.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) { return l.split(/\s*;\s*/); });
  }
  function nombreFr(t) { return Number(String(t).replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")); }

  function afficherBareme() {
    $("r-libelle").textContent = "Barème actuel : " + etat.bareme.libelle + (etat.baremeModifie ? " (modifié)" : "");
    document.querySelectorAll("#bareme [data-chemin]").forEach(function (c) {
      var v = lire(c.dataset.chemin);
      if (c.type === "checkbox") c.checked = !!v;
      else c.value = v === null || v === undefined ? "" : String(v);
    });
    $("r-tranches").value = etat.bareme.irsa.tranches.map(function (t) { return (t.jusqua === null ? "au-delà" : t.jusqua) + " ; " + P.formaterNombre(t.taux); }).join("\n");
    $("r-sme").value = etat.bareme.sme.map(function (s) { return s.depuis + " ; " + s.montant; }).join("\n");
    $("r-autres").value = (etat.bareme.autresChargesPatronales || []).map(function (c) { return c.libelle + " ; " + P.formaterNombre(c.taux); }).join("\n");
    $("r-erreur").textContent = "";
  }

  function lireBaremeSaisi() {
    var b = JSON.parse(JSON.stringify(etat.bareme));
    document.querySelectorAll("#bareme [data-chemin]").forEach(function (c) {
      var chemin = c.dataset.chemin.split(".");
      var o = b;
      for (var i = 0; i < chemin.length - 1; i++) o = o[chemin[i]];
      var k = chemin[chemin.length - 1];
      if (c.type === "checkbox") o[k] = c.checked;
      else if (c.dataset.texte) o[k] = c.value.trim() || "Organisme sanitaire";
      else if (c.value.trim() === "" && k === "personnesMax") o[k] = null;
      else {
        var n = nombreFr(c.value);
        if (!Number.isFinite(n)) throw new Error("Valeur invalide : « " + c.value + " ».");
        o[k] = n;
      }
    });
    b.irsa.tranches = lignesTexte($("r-tranches").value).map(function (l) {
      var limite = /^(au-?del[aà]|plus|∞|)$/i.test(l[0]) ? null : nombreFr(l[0]);
      if (limite !== null && !Number.isFinite(limite)) throw new Error("Tranche invalide : « " + l.join(" ; ") + " ».");
      return { jusqua: limite, taux: nombreFr(l[1]) };
    });
    b.sme = lignesTexte($("r-sme").value).map(function (l) {
      if (!/^\d{4}-\d{2}$/.test(l[0]) || !Number.isFinite(nombreFr(l[1]))) throw new Error("Ligne de SME invalide : « " + l.join(" ; ") + " ».");
      return { depuis: l[0], montant: nombreFr(l[1]) };
    });
    if (!b.sme.length) throw new Error("Indiquez au moins un salaire minimum d'embauche.");
    b.autresChargesPatronales = lignesTexte($("r-autres").value).map(function (l) {
      if (!l[0] || !Number.isFinite(nombreFr(l[1]))) throw new Error("Charge patronale invalide : « " + l.join(" ; ") + " ».");
      return { code: l[0].toLowerCase(), libelle: l[0], taux: nombreFr(l[1]) };
    });
    P.verifierBareme(b);
    return b;
  }

  document.querySelectorAll("#bareme input, #bareme textarea").forEach(function (c) {
    c.addEventListener("change", function () {
      try {
        etat.bareme = lireBaremeSaisi();
        etat.baremeModifie = true;
        $("r-erreur").textContent = "";
        $("r-libelle").textContent = "Barème actuel : " + etat.bareme.libelle + " (modifié)";
        sauver();
        calculRapide();
      } catch (err) {
        $("r-erreur").textContent = err.message;
      }
    });
  });

  document.querySelectorAll("[data-bareme]").forEach(function (b) {
    b.addEventListener("click", function () {
      etat.bareme = P.obtenirBareme(b.dataset.bareme);
      etat.baremeModifie = false;
      sauver();
      afficherBareme();
      calculRapide();
    });
  });

  // ---------------------------------------------------------------------------

  $("version").textContent = "Version " + P.VERSION + ".";
  calculRapide();
})();

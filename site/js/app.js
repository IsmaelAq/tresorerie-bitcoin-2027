/* Application : état unique des paramètres, deux modes d'affichage, appels au moteur Python (Web Worker). */
"use strict";

const $ = (id) => document.getElementById(id);
const CLES = { brouillon: "tb27.brouillon.v3", simulations: "tb27.simulations.v2", prefs: "tb27.prefs.v2" };
const stock = {
  lire(cle, defaut) { try { const v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; } catch (_) { return defaut; } },
  ecrire(cle, valeur) { try { localStorage.setItem(cle, JSON.stringify(valeur)); } catch (_) { /* stockage indisponible */ } },
};
const ANNEE = 2026;

/* ---------- Schéma des paramètres : une seule source pour les deux modes ---------- */
/* type : eur | pct | num | int | select | bool | lots ; etape : 1-3 dans l'assistant (null : hors assistant) */
const SCHEMA = [
  { id: "statut", type: "select", def: "FIA_OPCVM", options: ["FIA", "OPCVM", "FIA_OPCVM"], etape: 1, cat: "reglementaire", niveau: "essentiel", recharge: true },
  { id: "capitaux_propres", type: "eur", def: 1500000, etape: 1, cat: "societe", niveau: "essentiel", aide: true },
  { id: "frais_generaux", type: "eur", def: 1600000, etape: 1, cat: "societe", niveau: "essentiel", aide: true, min: 0 },
  { id: "encours_geres", type: "eur", def: 400000000, etape: 1, cat: "societe", niveau: "essentiel", aide: true, min: 0 },
  { id: "part_revenus_btc", type: "pct", def: 30, etape: 1, cat: "societe", niveau: "essentiel", aide: true, min: 0, max: 100, pas: 5 },
  { id: "resultat_hors_btc", type: "eur", def: 300000, etape: 1, cat: "societe", niveau: "avance", aide: true },
  { id: "conversion_tresorerie", type: "pct", def: 100, etape: 1, cat: "liquidite", niveau: "avance", aide: true, min: 0, max: 100, pas: 5 },
  { id: "profil_flux", type: "select", def: "mensuel", options: ["mensuel", "trimestriel", "annuel"], etape: 1, cat: "liquidite", niveau: "avance" },
  { id: "deductions_prudentielles", type: "eur", def: 0, etape: 1, cat: "reglementaire", niveau: "avance", aide: true, min: 0 },
  { id: "assurance_rc_pro", type: "bool", def: true, etape: 1, cat: "reglementaire", niveau: "avance", recharge: true, si: (p) => p.statut !== "OPCVM" },
  { id: "encours_fia", type: "eur", def: 0, etape: 1, cat: "reglementaire", niveau: "avance", aide: true, min: 0, si: (p) => p.statut !== "OPCVM" && !p.assurance_rc_pro },
  { id: "provision_ouverture", type: "bool", def: true, etape: 1, cat: "comptabilite", niveau: "avance" },
  { id: "autres_actifs_eligibles", type: "eur", def: 0, etape: 1, cat: "reglementaire", niveau: "avance", aide: true, min: 0 },

  { id: "lots", type: "lots", etape: 2, cat: "bitcoin", niveau: "essentiel" },
  { id: "cours_depart", type: "eur", def: 85000, etape: 2, cat: "bitcoin", niveau: "essentiel", min: 1, aideDyn: "cours" },
  { id: "tresorerie_eur", type: "eur", def: 600000, etape: 2, cat: "bitcoin", niveau: "essentiel", min: 0 },
  { id: "methode", type: "select", def: "CUMP", options: ["CUMP", "FIFO"], etape: 2, cat: "comptabilite", niveau: "avance" },
  { id: "frais_cession", type: "pct", def: 0.2, etape: 2, cat: "comptabilite", niveau: "avance", min: 0, pas: 0.05 },
  { id: "vente_volontaire", type: "pct", def: 0, etape: 2, cat: "liquidite", niveau: "avance", min: 0, max: 100, pas: 5 },
  { id: "tresorerie_minimum", type: "eur", def: 0, etape: 2, cat: "liquidite", niveau: "avance", aide: true, min: 0 },

  { id: "n_exercices", type: "select", def: "3", options: ["1", "2", "3", "5"], etape: 3, cat: "marche", niveau: "essentiel" },
  { id: "n_trajectoires", type: "int", def: 5000, etape: 3, cat: "marche", niveau: "essentiel", min: 100, max: 50000, pas: 1000 },
  { id: "modele", type: "select", def: "historique", options: ["historique", "sauts"], etape: 3, cat: "marche", niveau: "essentiel", recharge: true },
  { id: "lecture_fiscale", type: "select", def: "A", options: ["A", "B"], etape: 3, cat: "fiscalite", niveau: "essentiel", recharge: true },
  { id: "base_fiscale_b_ouverture", type: "select", def: "valeur_venale", options: ["valeur_venale", "cout"], etape: 3, cat: "fiscalite", niveau: "avance", aide: true },
  { id: "tendance_historique", type: "select", def: "0", options: ["0", "0.1", "-0.1", "historique"], etape: 3, cat: "marche", niveau: "avance", si: (p) => p.modele === "historique" },
  { id: "mois_par_bloc", type: "select", def: "3", options: ["1", "3", "6"], etape: 3, cat: "marche", niveau: "avance", si: (p) => p.modele === "historique" },
  { id: "derive", type: "pct", def: 0, etape: 3, cat: "marche", niveau: "avance", pas: 5, si: (p) => p.modele === "sauts" },
  { id: "volatilite", type: "pct", def: 50, etape: 3, cat: "marche", niveau: "avance", min: 1, pas: 5, si: (p) => p.modele === "sauts" },
  { id: "intensite_sauts", type: "num", def: 2, etape: 3, cat: "marche", niveau: "avance", min: 0, pas: 0.5, si: (p) => p.modele === "sauts" },
  { id: "moyenne_saut", type: "pct", def: -10, etape: 3, cat: "marche", niveau: "avance", pas: 1, si: (p) => p.modele === "sauts" },
  { id: "ecart_saut", type: "pct", def: 15, etape: 3, cat: "marche", niveau: "avance", min: 0, pas: 1, si: (p) => p.modele === "sauts" },
  { id: "graine", type: "int", def: 2027, etape: 3, cat: "marche", niveau: "avance" },
  { id: "taux_is", type: "pct", def: 25, etape: 3, cat: "fiscalite", niveau: "avance", min: 0, max: 60, pas: 0.5 },
  { id: "taux_reduit_pme", type: "bool", def: false, etape: 3, cat: "fiscalite", niveau: "avance", recharge: true },
  { id: "plafond_taux_reduit", type: "eur", def: 42500, etape: 3, cat: "fiscalite", niveau: "avance", min: 0, si: (p) => p.taux_reduit_pme },
  { id: "contribution_sociale", type: "bool", def: true, etape: 3, cat: "fiscalite", niveau: "avance" },
  { id: "provision_deductible", type: "bool", def: false, etape: 3, cat: "fiscalite", niveau: "avance" },
  { id: "deficit_reporte", type: "eur", def: 0, etape: 3, cat: "fiscalite", niveau: "avance", min: 0 },
  { id: "mois_paiement_is", type: "int", def: 5, etape: 3, cat: "liquidite", niveau: "avance", min: 1, max: 11, pas: 1 },

  { id: "strategie", type: "select", def: "collar", options: ["aucune", "puts", "collar", "calls"], etape: null, cat: "couverture", niveau: "essentiel", recharge: true },
  { id: "part", type: "pct", def: 50, etape: null, cat: "couverture", niveau: "essentiel", min: 0, max: 100, pas: 5 },
  { id: "k_put", type: "pct", def: 80, etape: null, cat: "couverture", niveau: "essentiel", min: 1, pas: 5 },
  { id: "k_call", type: "pct", def: 130, etape: null, cat: "couverture", niveau: "essentiel", min: 1, pas: 5 },
  { id: "reglement", type: "select", def: "especes", options: ["especes", "livraison"], etape: null, cat: "couverture", niveau: "essentiel", si: (p) => p.strategie !== "aucune" },
  { id: "vol_implicite", type: "pct", def: 55, etape: null, cat: "couverture", niveau: "avance", min: 1, pas: 5 },
  { id: "taux_options", type: "pct", def: 2, etape: null, cat: "couverture", niveau: "avance", pas: 0.25 },
  { id: "frais_transaction", type: "pct", def: 0.25, etape: null, cat: "couverture", niveau: "avance", min: 0, pas: 0.05 },
  { id: "collateral", type: "pct", def: 0, etape: null, cat: "couverture", niveau: "avance", min: 0, max: 100, pas: 5 },
  { id: "couverture_documentee", type: "bool", def: false, etape: null, cat: "couverture", niveau: "avance", recharge: true },
  { id: "comptabilite_couverture", type: "bool", def: false, etape: null, cat: "couverture", niveau: "avance", recharge: true, desactive: (p) => !p.couverture_documentee },
  { id: "efficacite_couverture", type: "pct", def: 100, etape: null, cat: "couverture", niveau: "avance", aide: true, min: 0, max: 100, pas: 5, si: (p) => p.couverture_documentee && p.comptabilite_couverture },
  { id: "appliquer_resultats", type: "bool", def: false, etape: null, cat: "couverture", niveau: "essentiel" },
];
const PAR_ID = Object.fromEntries(SCHEMA.map((f) => [f.id, f]));
const DEFAUTS = Object.fromEntries(SCHEMA.filter((f) => f.type !== "lots").map((f) => [f.id, f.def]));
DEFAUTS.lots = [[25, 60000], [15, 110000]];
DEFAUTS.choc_perso = -50;
Object.assign(DEFAUTS, { choc_direct: -50, opt_contrainte: "proba_sous_minimum", opt_limite: 5, opt_cout: "economique", choc_journal: -50 });

const prefs = stock.lire(CLES.prefs, {});
const etat = {
  params: { ...DEFAUTS, ...stock.lire(CLES.brouillon, {}) },
  mode: prefs.mode === "expert" ? "expert" : "simplifie",
  vue: "tableau", etape: 1, pret: false, historique: null, exigence: null,
  resultats: null, stress: null, sensibilite: null, precedent: null, parametresResultats: null,
  inverse: null, politiques: null, optimisation: null, journal: null, modifie: false,
  vueMatrice: "marge", anneeHisto: 0, calcul: false,
};
LANGUE = prefs.langue === "en" ? "en" : "fr";

/* ---------- Formats ---------- */
const locale = () => (LANGUE === "en" ? "en-GB" : "fr-FR");
const euros = (v) => (v == null || !isFinite(v) ? "—" : new Intl.NumberFormat(locale(), { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v));
const compact = (v) => (v == null || !isFinite(v) ? "—" : new Intl.NumberFormat(locale(), { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 }).format(v));
const pct = (v, dec = 1) => (v == null || !isFinite(v) ? "—" : new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: dec }).format(v));
const nombre = (v, dec = 0) => (v == null || !isFinite(v) ? "—" : new Intl.NumberFormat(locale(), { maximumFractionDigits: dec }).format(v));
const echapper = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- Moteur (Web Worker) ---------- */
let worker = null, prochainId = 1;
const attentes = new Map();
function demarrerMoteur() {
  worker = new Worker("js/worker.js?v=14");
  worker.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === "etat") afficherEtat(t(m.cle));
    else if (m.type === "pret") {
      etat.pret = true; etat.historique = m.historique;
      if (etat.historique && !stock.lire(CLES.brouillon, {}).cours_depart) etat.params.cours_depart = Math.round(etat.historique.dernier_cours);
      if (!etat.historique && etat.params.modele === "historique") etat.params.modele = "sauts";
      afficherEtat(t("etat.pret"));
      setTimeout(() => { if (!etat.calcul) afficherEtat(""); }, 2500);
      majInfosDonnees(); majExigence(); rendre();
      if (!etat.resultats) lancerTout(true);
    } else if (m.type === "echec") afficherEtat(t("etat.erreur_moteur") + m.message, true);
    else if (attentes.has(m.id)) {
      const { ok, ko } = attentes.get(m.id); attentes.delete(m.id);
      m.type === "resultat" ? ok(m.resultat) : ko(new Error(m.message));
    }
  };
  worker.onerror = (e) => afficherEtat(t("etat.erreur_moteur") + (e.message || ""), true);
}
function appeler(fonction, parametres) {
  return new Promise((ok, ko) => { const id = prochainId++; attentes.set(id, { ok, ko }); worker.postMessage({ id, fonction, parametres }); });
}

/* ---------- État affiché ---------- */
function afficherEtat(texte, erreur = false, progression = null) {
  $("etat").hidden = !texte;
  $("etat-texte").textContent = texte;
  $("etat").classList.toggle("erreur", erreur);
  $("progression").hidden = progression == null;
  if (progression != null) $("progression").firstElementChild.style.width = Math.round(progression * 100) + "%";
}

/* ---------- Paramètres envoyés au moteur (mêmes pour les deux modes) ---------- */
function parametresMoteur() {
  const p = etat.params;
  const n = (v) => Number(v);
  const lots = (p.lots || []).map(([q, c]) => [n(q), n(c)]).filter(([q, c]) => q > 0 && c > 0);
  if (!lots.length) throw new Error(LANGUE === "en" ? "Enter at least one Bitcoin purchase." : "Saisissez au moins un achat de bitcoin.");
  const verifs = ["capitaux_propres", "frais_generaux", "encours_geres", "cours_depart", "tresorerie_eur", "n_trajectoires"];
  for (const id of verifs) if (!isFinite(n(p[id]))) throw new Error((LANGUE === "en" ? "Invalid value: " : "Valeur invalide : ") + t("p." + id));
  return {
    annee_depart: ANNEE, lots, methode: p.methode,
    tresorerie_eur: n(p.tresorerie_eur), capitaux_propres: n(p.capitaux_propres), deductions_prudentielles: n(p.deductions_prudentielles),
    frais_generaux: n(p.frais_generaux), encours_geres: n(p.encours_geres), statut: p.statut, encours_fia: n(p.encours_fia),
    assurance_rc_pro: !!p.assurance_rc_pro, provision_ouverture: p.provision_ouverture !== false,
    base_fiscale_b_ouverture: p.base_fiscale_b_ouverture || "valeur_venale", conversion_tresorerie: n(p.conversion_tresorerie ?? 100) / 100,
    profil_flux: p.profil_flux || "mensuel", autres_actifs_eligibles: n(p.autres_actifs_eligibles || 0), resultat_hors_btc: n(p.resultat_hors_btc), part_revenus_btc: n(p.part_revenus_btc ?? 0) / 100, cours_depart: n(p.cours_depart),
    taux_is: n(p.taux_is) / 100, taux_reduit_pme: !!p.taux_reduit_pme, plafond_taux_reduit: n(p.plafond_taux_reduit),
    contribution_sociale: !!p.contribution_sociale, lecture_fiscale: p.lecture_fiscale, provision_deductible: !!p.provision_deductible,
    deficit_reporte: n(p.deficit_reporte), tresorerie_minimum: n(p.tresorerie_minimum), frais_cession: n(p.frais_cession) / 100,
    vente_volontaire: n(p.vente_volontaire) / 100, mois_paiement_is: n(p.mois_paiement_is), n_exercices: n(p.n_exercices),
    scenario: {
      modele: p.modele, n_trajectoires: Math.round(n(p.n_trajectoires)), graine: Math.round(n(p.graine)), mois_par_bloc: n(p.mois_par_bloc),
      tendance_historique: p.tendance_historique === "historique" ? null : n(p.tendance_historique),
      derive: n(p.derive) / 100, volatilite: n(p.volatilite) / 100, intensite_sauts: n(p.intensite_sauts),
      moyenne_saut: n(p.moyenne_saut) / 100, ecart_saut: n(p.ecart_saut) / 100,
    },
    couverture: {
      strategie: p.appliquer_resultats ? p.strategie : "aucune", strategie_affichee: p.strategie,
      part: n(p.part) / 100, k_put: n(p.k_put) / 100, k_call: n(p.k_call) / 100, volatilite: n(p.vol_implicite) / 100,
      taux: n(p.taux_options) / 100, frais_transaction: n(p.frais_transaction) / 100, collateral: n(p.collateral) / 100,
      comptabilite_couverture: !!(p.couverture_documentee && p.comptabilite_couverture), reglement: p.reglement || "especes",
      efficacite: n(p.efficacite_couverture ?? 100) / 100,
    },
    optimisation: { contrainte: p.opt_contrainte, cout: p.opt_cout,
      limite: p.opt_contrainte === "marge_min_p5" ? n(p.opt_limite) : n(p.opt_limite) / 100 },
    choc_journal: isFinite(n(p.choc_journal)) ? n(p.choc_journal) / 100 : -0.5,
    choc_personnalise: isFinite(n(p.choc_perso)) && p.choc_perso !== "" ? n(p.choc_perso) / 100 : null,
  };
}
function enregistrerBrouillon() { stock.ecrire(CLES.brouillon, etat.params); }

/* ---------- Valeurs dérivées (affichées en direct) ---------- */
function derives() {
  const p = etat.params;
  const lots = (p.lots || []).filter(([q, c]) => q > 0 && c > 0);
  const q = lots.reduce((a, [x]) => a + Number(x), 0);
  const cout = lots.reduce((a, [x, c]) => a + x * c, 0);
  const vv = q * Number(p.cours_depart || 0);
  const total = vv + Number(p.tresorerie_eur || 0);
  return { q, cout, vv, ecart: vv - cout, part: total > 0 ? vv / total : 0, pru: q > 0 ? cout / q : 0 };
}
let minuterieExigence = null;
function majExigence() {
  if (!etat.pret) return;
  clearTimeout(minuterieExigence);
  minuterieExigence = setTimeout(async () => {
    try { etat.exigence = await appeler("evaluer_exigence", parametresMoteur()); } catch (_) { etat.exigence = null; }
    majInfosVives();
  }, 200);
}

/* ---------- Champs ---------- */
function libelle(f) { return t("p." + f.id); }
function champ(f, opts = {}) {
  const p = etat.params;
  if (f.si && !f.si(p)) return null;
  if (f.type === "lots") return etat.mode === "expert" ? champLots() : champPosition();
  const id = "f-" + f.id;
  if (f.type === "bool") {
    const l = document.createElement("label");
    l.className = "coche";
    l.innerHTML = `<input type="checkbox" id="${id}"><span>${echapper(libelle(f))}</span>`;
    const i = l.querySelector("input");
    i.checked = !!p[f.id];
    if (f.desactive && f.desactive(p)) i.disabled = true;
    i.addEventListener("change", () => changer(f, i.checked));
    return l;
  }
  const l = document.createElement("label");
  l.className = "champ";
  const unite = f.type === "pct" ? " (%)" : "";
  const aide = f.aideDyn === "cours" ? aideCours() : f.aide ? t(`p.${f.id}.aide`) : "";
  let html = `<span class="libelle">${echapper(libelle(f))}${libelle(f).includes("%") ? "" : unite}${aide ? `<span class="info" tabindex="0" role="note" aria-label="${echapper(aide)}" data-tip="${echapper(aide)}">i</span>` : ""}</span>`;
  const borne = opts.curseur && CURSEURS[f.id];
  if (f.type === "eur") {
    html += `<span class="montant"><input type="text" id="${id}" inputmode="decimal" autocomplete="off" spellcheck="false"><span class="unite">€</span></span>`;
    const echelle = borne ? echelleCurseur(f.id, Number(p[f.id]) || 0) : null;
    if (borne) html += `<input type="range" class="curseur" min="${echelle.min}" max="${echelle.max}" step="${echelle.pas}" aria-label="${echapper(libelle(f))}">`;
    if (aide) html += `<small class="aide-texte">${echapper(aide)}</small>`;
    l.innerHTML = html;
    const e = l.querySelector("input[type=text]"), c = l.querySelector("input[type=range]");
    e.value = montantTexte(p[f.id]);
    if (c) c.value = echelle.vers(Number(p[f.id]) || 0);
    e.addEventListener("input", () => { const v = lireMontant(e.value); if (!isNaN(v)) { if (c) c.value = echelle.vers(v); changer(f, v); } else if (e.value.trim() === "") changer(f, ""); });
    e.addEventListener("blur", () => { e.value = montantTexte(p[f.id]); });
    if (c) c.addEventListener("input", () => { const v = echelle.depuis(Number(c.value)); e.value = montantTexte(v); changer(f, v); });
    return l;
  }
  if (f.type === "select") {
    html += `<select id="${id}">${f.options.map((o) => `<option value="${o}">${echapper(t(`p.${f.id}.${o}`))}</option>`).join("")}</select>`;
  } else {
    const attrs = [f.min != null ? `min="${f.min}"` : "", f.max != null ? `max="${f.max}"` : "", `step="${f.pas ?? (f.type === "eur" ? 1000 : 1)}"`].join(" ");
    html += `<input type="number" id="${id}" ${attrs} inputmode="decimal">`;
    if (borne && f.type === "pct") html += `<input type="range" class="curseur" min="${borne[0]}" max="${borne[1]}" step="${borne[2]}" aria-label="${echapper(libelle(f))}">`;
  }
  if (aide) html += `<small class="aide-texte">${echapper(aide)}</small>`;
  l.innerHTML = html;
  const e = l.querySelector("select, input");
  e.value = p[f.id];
  if (f.type === "select") e.addEventListener("change", () => changer(f, e.value));
  else e.addEventListener("input", () => { const c = l.querySelector("input[type=range]"); if (c && e.value !== "") c.value = e.value; changer(f, e.value === "" ? "" : Number(e.value)); });
  const cp = l.querySelector("input[type=range]");
  if (cp && f.type === "pct") { cp.value = p[f.id]; cp.addEventListener("input", () => { e.value = cp.value; changer(f, Number(cp.value)); }); }
  return l;
}
function aideCours() {
  const h = etat.historique;
  return h ? t("donnees.cours", { c: euros(h.dernier_cours), d: h.fin }) : "";
}
function champLots() {
  const box = document.createElement("div");
  box.className = "lots champ";
  const lots = etat.params.lots;
  box.innerHTML = `<span>${echapper(t("p.lots"))}</span>
    <table><thead><tr><th scope="col">${t("p.lots.quantite")}</th><th scope="col">${t("p.lots.prix")}</th><th scope="col"><span class="sr-only">${t("p.lots.retirer")}</span></th></tr></thead><tbody></tbody></table>
    <small>${t("p.lots.aide")}</small>`;
  const tbody = box.querySelector("tbody");
  lots.forEach((lot, i) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td><input type="number" min="0" step="0.01" aria-label="${t("p.lots.quantite")} ${i + 1}" value="${lot[0]}"></td>
      <td><span class="montant"><input type="text" inputmode="decimal" aria-label="${t("p.lots.prix")} ${i + 1}" value="${montantTexte(lot[1])}"><span class="unite">€</span></span></td>
      <td><button type="button" class="retirer" aria-label="${t("p.lots.retirer")} ${i + 1}">✕</button></td>`;
    const [iq, ip] = tr.querySelectorAll("input");
    iq.addEventListener("input", () => { lots[i][0] = Number(iq.value); apresChangement(false); });
    ip.addEventListener("input", () => { const v = lireMontant(ip.value); if (!isNaN(v)) { lots[i][1] = v; apresChangement(false); } });
    ip.addEventListener("blur", () => { ip.value = montantTexte(lots[i][1]); });
    tr.querySelector("button").addEventListener("click", () => { if (lots.length > 1) { lots.splice(i, 1); apresChangement(true); } });
    tbody.appendChild(tr);
  });
  const ajout = document.createElement("button");
  ajout.type = "button"; ajout.className = "btn secondaire petit"; ajout.textContent = t("p.lots.ajouter");
  ajout.addEventListener("click", () => { lots.push([1, Math.round(Number(etat.params.cours_depart) || 80000)]); apresChangement(true); });
  box.appendChild(ajout);
  return box;
}
function champPosition() {
  const box = document.createElement("div");
  box.className = "position-simple";
  const d = derives();
  box.innerHTML = `<label class="champ"><span class="libelle">${t("p.position.quantite")}</span>
      <span class="montant"><input type="text" id="f-quantite" inputmode="decimal" autocomplete="off"><span class="unite">BTC</span></span></label>
    <label class="champ"><span class="libelle">${t("p.position.pru")}<span class="info" tabindex="0" role="note" aria-label="${echapper(t("p.position.aide"))}" data-tip="${echapper(t("p.position.aide"))}">i</span></span>
      <span class="montant"><input type="text" id="f-pru" inputmode="decimal" autocomplete="off"><span class="unite">€</span></span></label>
    ${etat.params.lots.length > 1 ? `<small class="note-lots">${t("p.position.lots", { n: etat.params.lots.length })}</small>` : ""}`;
  const iq = box.querySelector("#f-quantite"), ip = box.querySelector("#f-pru");
  iq.value = montantTexte(d.q); ip.value = montantTexte(Math.round(d.pru));
  const maj = () => {
    const q = lireMontant(iq.value), c = lireMontant(ip.value);
    if (!(q > 0) || !(c > 0)) return;
    etat.params.lots = [[q, c]];
    const n = box.querySelector(".note-lots"); if (n) n.remove();
    apresChangement(false);
  };
  iq.addEventListener("input", maj); ip.addEventListener("input", maj);
  iq.addEventListener("blur", () => { iq.value = montantTexte(derives().q); });
  ip.addEventListener("blur", () => { ip.value = montantTexte(Math.round(derives().pru)); });
  return box;
}
function changer(f, valeur) {
  etat.params[f.id] = valeur;
  apresChangement(!!f.recharge, f);
}
/* Les valeurs par défaut décrivent une société de gestion type, avec des chiffres fictifs :
   on le dit tant qu'elles n'ont pas été remplacées. */
function estExempleType() {
  const p = etat.params, champs = ["capitaux_propres", "frais_generaux", "encours_geres", "tresorerie_eur", "resultat_hors_btc", "part_revenus_btc", "statut"];
  return champs.every((k) => String(p[k]) === String(DEFAUTS[k])) && JSON.stringify(p.lots) === JSON.stringify(DEFAUTS.lots);
}
function apresChangement(recharger, f) {
  enregistrerBrouillon();
  const ex = $("exemple-type"); if (ex) ex.hidden = !estExempleType();
  if (etat.resultats && !etat.modifie) { etat.modifie = true; document.querySelectorAll(".signal-modifie").forEach((e) => { e.hidden = false; }); }
  if (!f || ["statut", "frais_generaux", "encours_geres", "encours_fia", "assurance_rc_pro"].includes(f.id)) majExigence();
  if (recharger) { rendreVue(etat.vue); return; }
  majInfosVives(); majSituation();
  if (f && f.cat === "couverture") majProfil();
  etat.apercuChocSeul = false;
  planifierApercu();
}

/* ---------- Infos vives (panneau latéral) ---------- */
function blocInfosVives() {
  const box = document.createElement("div");
  box.className = "carte indicateurs-vifs";
  box.id = "infos-vives";
  return box;
}
function majInfosVives() {
  const box = $("infos-vives");
  if (!box) return;
  const d = derives(), ex = etat.exigence, p = etat.params;
  const fpr = Number(p.capitaux_propres) - Number(p.deductions_prudentielles || 0);
  box.innerHTML = `<dl>
    <dt>${t("info.valeur")}</dt><dd>${euros(d.vv)}</dd>
    <dt>${t("info.cout")}</dt><dd>${euros(d.cout)}</dd>
    <dt>${t("info.latent")}</dt><dd class="${d.ecart < 0 ? "negatif" : ""}">${euros(d.ecart)}</dd>
    ${d.ecart < 0 ? `<dt>${t("info.provision_ouverture")}</dt><dd>${p.provision_ouverture !== false ? t("info.deja_constatee") : t("info.a_constater")}</dd>` : ""}
    <dt>${t("info.part")}</dt><dd>${pct(d.part)}</dd>
    <dt>${t("info.minimum")}</dt><dd>${ex ? euros(ex.minimum) : "…"}</dd>
    ${ex ? `<dt class="detail">${t("info.min_detail")}</dt><dd class="detail">max(${compact(ex.complement_encours)} ; ${compact(ex.quart_frais_generaux)})${ex.supplement_rc_pro > 0 ? ` + ${compact(ex.supplement_rc_pro)} RC pro` : ""}</dd>` : ""}
    <dt>${t("info.seuil")}</dt><dd>${ex ? euros(ex.seuil_placement) : "…"}</dd>
    <dt>${t("info.marge_initiale")}</dt><dd class="${ex && fpr - ex.minimum < 0 ? "negatif" : ""}">${ex ? euros(fpr - ex.minimum) : "…"}</dd>
  </dl>${ex ? `<p class="aide" style="margin:12px 0 0">${echapper(t("p.statut." + ex.statut))} · RG AMF ${ex.article_minimum} / ${ex.article_placement}</p>` : ""}`;
}

/* ---------- Navigation : 4 entrées, l'analyse des risques en onglets ---------- */
const VUES = ["tableau", "simulation", "analyse", "methodologie", "feuille", "reglages"];
const ONGLETS = ["stress", "sensibilite", "liquidite", "couverture", "politiques"];
const ANCIENNES = { accueil: "tableau", resultats: "tableau", stress: "analyse/stress", couverture: "analyse/couverture", politiques: "analyse/politiques" };
etat.onglet = "stress";
function afficherVue(cible) {
  cible = ANCIENNES[cible] || cible || "tableau";
  let [vue, onglet] = cible.split("/");
  if (!VUES.includes(vue)) vue = "tableau";
  if (vue === "analyse" && ONGLETS.includes(onglet)) etat.onglet = onglet;
  const change = etat.vue !== vue;
  etat.vue = vue;
  VUES.forEach((v) => { const e = $("vue-" + v); e.hidden = v !== vue; if (v !== vue) e.innerHTML = ""; });
  document.querySelectorAll("#navigation a").forEach((a) => { if (a.dataset.vue === vue) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  rendreVue(vue);
  if (change) window.scrollTo({ top: 0 });
}
function suivreAncre() {
  const h = location.hash.slice(1);
  if (h === "presentation") { if (typeof ouvrirPresentation === "function") ouvrirPresentation(); return; }
  if (h === "cas/trou-air") { chargerCasTrouAir(); return; }
  if (typeof fermerPresentation === "function" && !$("presentation").hidden) fermerPresentation();
  afficherVue(h);
}
window.addEventListener("hashchange", suivreAncre);
function aller(cible) { if (location.hash !== "#" + cible) location.hash = cible; else afficherVue(cible); }

function rendreVue(vue) {
  ({ tableau: rendreTableau, simulation: rendreSimulation, analyse: rendreAnalyse, methodologie: rendreMethodologie, feuille: rendreFeuille, reglages: rendreReglages })[vue]();
}
function rendre() {
  appliquerTextes();
  document.body.classList.toggle("mode-expert", etat.mode === "expert");
  document.querySelectorAll("#bascule-mode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === etat.mode));
  document.querySelectorAll("#bascule-langue button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.langue === LANGUE));
  $("lien-reglages").title = t("nav.reglages");
  $("pied").innerHTML = t("pied", { lien: `<a href="${SOURCES.code}">github.com/IsmaelAq/tresorerie-bitcoin-2027</a>` });
  majInfosDonnees();
  rendreVue(etat.vue);
}
function majInfosDonnees() {
  const h = etat.historique;
  $("info-donnees").textContent = !etat.pret ? "" : h ? t("donnees.historique", { n: nombre(h.n), d: h.debut, f: h.fin, t: pct(h.tendance_annuelle, 0), v: pct(h.volatilite_annuelle, 0) }) : t("donnees.absent");
}
document.querySelectorAll("#bascule-mode button").forEach((b) => b.addEventListener("click", () => {
  etat.mode = b.dataset.mode; stock.ecrire(CLES.prefs, { mode: etat.mode, langue: LANGUE }); rendre();
}));
document.querySelectorAll("#bascule-langue button").forEach((b) => b.addEventListener("click", () => {
  LANGUE = b.dataset.langue; stock.ecrire(CLES.prefs, { mode: etat.mode, langue: LANGUE }); rendre();
}));

/* ---------- Scénario d'exemple ---------- */
async function explorerExemple() {
  const cours = etat.historique ? Math.round(etat.historique.dernier_cours) : DEFAUTS.cours_depart;
  etat.params = { ...DEFAUTS, lots: DEFAUTS.lots.map((l) => [...l]), cours_depart: cours, modele: etat.historique ? "historique" : "sauts" };
  enregistrerBrouillon(); majExigence();
  await lancerTout();
}

/* ---------- Simulation : un formulaire, rangé par thème ; le mode règle ce qui est déplié ---------- */
function boutonLancer(texte, classe = "btn accent") {
  const b = document.createElement("button");
  b.type = "button"; b.className = classe + " lancer"; b.textContent = texte;
  b.disabled = !etat.pret || etat.calcul;
  b.addEventListener("click", () => lancerTout());
  return b;
}
function valeurAffichee(f) {
  const v = etat.params[f.id];
  if (f.type === "bool") return v ? t("commun.oui") : t("commun.non");
  if (f.type === "select") return t(`p.${f.id}.${v}`);
  if (f.type === "eur") return euros(Number(v));
  if (f.type === "pct") return nombre(Number(v), 2) + " %";
  return nombre(Number(v), 2);
}
function infoComptes() {
  const p = document.createElement("div");
  p.innerHTML = `<p class="aide" style="margin:4px 0 8px">${t("info.comptes")}</p>`;
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn secondaire petit"; b.textContent = t("info.yadan");
  b.addEventListener("click", ouvrirYadan);
  p.appendChild(b);
  return p;
}
const CATS_EXPERT = ["societe", "bitcoin", "reglementaire", "comptabilite", "fiscalite", "marche", "liquidite", "couverture"];
function rendreSimulation() {
  const v = $("vue-simulation");
  const avance = etat.mode === "expert";
  v.innerHTML = `<div class="tete-vue"><div><h1>${t("sim.titre")}</h1><p class="intro">${t(avance ? "sim.intro.avance" : "sim.intro.simplifie")}</p></div></div>`;
  const col = document.createElement("div"); col.className = "deux-col";
  const principal = document.createElement("div"); principal.className = "principal";
  const cote = document.createElement("aside"); cote.className = "cote";
  CATS_EXPERT.forEach((cat) => {
    const champs = SCHEMA.filter((f) => f.cat === cat);
    const ess = champs.filter((f) => f.niveau === "essentiel"), av = champs.filter((f) => f.niveau !== "essentiel");
    const sec = document.createElement("section"); sec.className = "groupe";
    sec.innerHTML = `<h2>${t("cat." + cat)}</h2>`;
    const g = document.createElement("div"); g.className = "champs";
    (avance ? champs : ess).forEach((f) => { const c = champ(f); if (c) g.appendChild(c); });
    if (g.children.length) sec.appendChild(g);
    if (!avance && av.length) {
      const det = document.createElement("details"); det.className = "avances";
      const visibles = av.filter((f) => !f.si || f.si(etat.params)).length;
      det.innerHTML = `<summary>${t("assistant.avances")} (${visibles})</summary>`;
      const g2 = document.createElement("div"); g2.className = "champs";
      av.forEach((f) => { const c = champ(f); if (c) g2.appendChild(c); });
      det.appendChild(g2);
      sec.appendChild(det);
    }
    if (cat === "comptabilite") sec.appendChild(infoComptes());
    if (cat === "fiscalite") sec.insertAdjacentHTML("beforeend", `<p class="aide hypothese" style="margin:0">${t("p.lecture_fiscale.B")}</p>`);
    if (cat === "couverture") sec.insertAdjacentHTML("beforeend", `<p class="aide hypothese" style="margin:0">${t("sim.couverture_note")}</p>`);
    principal.appendChild(sec);
  });
  const act = document.createElement("div"); act.className = "carte lancement";
  act.innerHTML = `<h2>${t("sim.lancer_titre")}</h2><p class="aide" style="margin:0 0 12px">${t("sim.lancer_txt")}</p>`;
  act.appendChild(boutonLancer(t("assistant.lancer"), "btn accent large"));
  const ex = document.createElement("button"); ex.type = "button"; ex.className = "btn secondaire petit"; ex.textContent = t("accueil.exemple");
  ex.style.marginTop = "10px"; ex.disabled = !etat.pret || etat.calcul; ex.addEventListener("click", explorerExemple);
  act.appendChild(ex);
  cote.append(act, blocInfosVives());
  col.append(principal, cote);
  v.appendChild(col);
  majInfosVives();
}

/* ---------- Lancement : simulation, stress, sensibilité ---------- */
function kpis(r) {
  const s = r.synthese, E = s.exercices.length;
  return { marge: s.marge_quantiles["50"][E - 1], seuil: s.proba_sous_minimum, vente: s.proba_vente_forcee, dd: s.drawdown_tresorerie_quantiles[1] };
}
async function lancerTout(auto = false) {
  if (!etat.pret || etat.calcul) return;
  let p;
  try { p = parametresMoteur(); } catch (e) { afficherEtat(e.message, true); return; }
  etat.calcul = true;
  document.querySelectorAll(".btn.accent, .lancer").forEach((b) => { b.disabled = true; });
  const t0 = performance.now();
  try {
    afficherEtat(`${t("etat.calcul")} : ${t("etape.simulation")} (1/5)`, false, 0.05);
    const r = await appeler("lancer", p);
    afficherEtat(`${t("etat.calcul")} : ${t("etape.stress")} (2/5)`, false, 0.6);
    const st = await appeler("stress", p);
    afficherEtat(`${t("etat.calcul")} : ${t("etape.inverse")} (3/5)`, false, 0.7);
    const inv = await appeler("inverse", p);
    afficherEtat(`${t("etat.calcul")} : ${t("etape.sensibilite")} (4/5)`, false, 0.8);
    const se = await appeler("sensibilite", p);
    afficherEtat(`${t("etat.calcul")} : ${t("etape.politiques")} (5/5)`, false, 0.9);
    const pol = await appeler("politiques", p);
    if (etat.resultats) etat.precedent = kpis(etat.resultats);
    etat.resultats = r; etat.stress = st; etat.sensibilite = se; etat.inverse = inv; etat.politiques = pol;
    etat.optimisation = null; etat.journal = null;
    etat.parametresResultats = JSON.parse(JSON.stringify(etat.params));
    etat.anneeHisto = 0;
    afficherEtat(t("etat.termine", { s: nombre((performance.now() - t0) / 1000, 1) }), false, 1);
    setTimeout(() => { if (!etat.calcul) afficherEtat(""); }, 4000);
    etat.modifie = false;
    if (!auto && etat.vue === "simulation") aller("tableau"); else rendreVue(etat.vue);
    setTimeout(() => planifierApercu(true), 0);
  } catch (e) {
    afficherEtat(t("etat.erreur") + e.message, true);
  } finally {
    etat.calcul = false;
    document.querySelectorAll(".btn.accent, .lancer").forEach((b) => { b.disabled = !etat.pret; });
  }
}

/* ---------- Résultats ---------- */
function niveau(type, v, minimum) {
  if (type === "proba") return v < 0.05 ? "faible" : v < 0.2 ? "modere" : "eleve";
  if (type === "dd") return v < 0.3 ? "faible" : v < 0.6 ? "modere" : "eleve";
  if (type === "marge") return v.p5 >= 0 && v.med >= 0.5 * minimum ? "faible" : v.med >= 0 ? "modere" : "eleve";
  return "modere";
}
function delta(cle, v, format) {
  const pr = etat.precedent;
  if (!pr || pr[cle] == null) return "";
  const d = v - pr[cle];
  const signe = d > 0 ? "+" : d < 0 ? "−" : "±";
  return `<span class="delta">${t("res.precedente", { d: signe + format(Math.abs(d)) })}</span>`;
}
function carteKpi(cle, titre, valeur, texte, niv, d) {
  return `<div class="kpi ${niv}"><span class="etiquette">${titre}</span><span class="valeur">${valeur}</span>
    <span class="niveau">${t("res.niveau." + niv)}</span><span class="texte">${texte}</span>${d}</div>`;
}
function libelleAnnee(i, E) { return i % 12 === 0 ? (i === 0 ? "31/12/" + ANNEE : String(ANNEE + i / 12)) : null; }
function moisTexte(i) {
  // Mois i compté depuis décembre de l'année de départ (i = 4 : avril). Premier jour du mois :
  // partir du 31 décembre et ajouter des mois débordait (31 avril → mai).
  const d = new Date(Date.UTC(ANNEE, 11 + i, 1));
  return new Intl.DateTimeFormat(locale(), { month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}
function bulleQuantiles(q, i, titre, format) {
  return `<b>${titre}</b><br>95 % ${format(q["95"][i])}<br>75 % ${format(q["75"][i])}<br><b>${t("commun.mediane")} ${format(q["50"][i])}</b><br>25 % ${format(q["25"][i])}<br>5 % ${format(q["5"][i])}`;
}
/* ---------- Vue d'ensemble : hypothèses à gauche, résultats en quatre questions à droite ---------- */
const CHAMPS_TABLEAU = ["capitaux_propres", "frais_generaux", "encours_geres", "part_revenus_btc", "lots", "cours_depart", "tresorerie_eur", "n_exercices", "lecture_fiscale"];
const CHAMPS_TABLEAU_AVANCE = ["statut", "resultat_hors_btc", "modele", "n_trajectoires"];
function situationLocale() {
  const d = derives(), ex = etat.exigence, p = etat.params;
  const fpr = Number(p.capitaux_propres) - Number(p.deductions_prudentielles || 0);
  return { valeur_btc: d.vv, tresorerie_eur: Number(p.tresorerie_eur || 0), allocation_btc: d.part, perte: Math.max(-d.ecart, 0),
    fonds_propres_reglementaires: fpr, minimum_amf: ex ? ex.minimum : null, marge_reglementaire: ex ? fpr - ex.minimum : null };
}
function chiffre(libelleCle, valeur, note, classe = "") {
  return `<div class="chiffre ${classe}"><span class="etiquette">${t(libelleCle)}</span><span class="valeur">${valeur}</span>${note ? `<span class="note">${note}</span>` : ""}</div>`;
}
function majSituation() {
  const box = $("q-situation");
  if (!box) return;
  const i = situationLocale();
  box.innerHTML = `<div class="chiffres">
      ${chiffre("info.valeur", compact(i.valeur_btc), t("tb.part", { p: pct(i.allocation_btc, 0) }))}
      ${chiffre("ouv.tresorerie", compact(i.tresorerie_eur), "")}
      ${chiffre("stress.l.fonds_propres_reglementaires", compact(i.fonds_propres_reglementaires), i.minimum_amf != null ? t("tb.minimum", { m: compact(i.minimum_amf) }) : "")}
      ${chiffre("info.marge_initiale", i.marge_reglementaire != null ? compact(i.marge_reglementaire) : "…", "", i.marge_reglementaire < 0 ? "negatif" : "")}
    </div>
    <p class="phrase">${i.perte > 0 ? t(etat.params.provision_ouverture !== false ? "tb.perte_provisionnee" : "tb.perte_a_provisionner", { p: compact(i.perte) }) : t("tb.gain_latent")}</p>`;
}
function pistes(r) {
  const s = r.synthese, P = etat.parametresResultats, A = r.comparaison.A, B = r.comparaison.B, out = [];
  const inv = etat.inverse && etat.inverse.seuils;
  if (inv && inv.minimum.baisse) out.push(["stress", t("piste.seuil", { c: pct(-inv.minimum.baisse.choc, 0) })]);
  if (s.proba_sous_minimum >= 0.05 || (inv && inv.minimum.baisse && inv.minimum.baisse.choc > -0.6)) out.push(["politiques", t("piste.allocation", { p: pct(r.situation_initiale.allocation_btc, 0) })]);
  if (Math.abs(B.proba_vente_forcee - A.proba_vente_forcee) >= 0.05 || Math.abs(B.impot_cumule_median - A.impot_cumule_median) > 0.2 * Math.max(A.impot_cumule_median, 1)) out.push(["liquidite", t("piste.fiscal", { a: pct(A.proba_vente_forcee), b: pct(B.proba_vente_forcee) })]);
  if (s.drawdown_tresorerie_quantiles[1] >= 0.5) out.push(["couverture", t("piste.couverture", { d: pct(s.drawdown_tresorerie_quantiles[1], 0) })]);
  const strat = P.appliquer_resultats ? P.strategie : "aucune";
  if ((strat === "collar" || strat === "calls") && (P.reglement || "especes") === "especes") out.push(["couverture", t("piste.calls")]);
  if (out.length < 3) out.push(["sensibilite", t("piste.sensibilite")]);
  if (!out.some(([o]) => o === "politiques")) out.push(["politiques", t("piste.politiques", { p: pct(r.situation_initiale.allocation_btc, 0) })]);
  return out.slice(0, 4);
}
function rendreTableau() {
  const v = $("vue-tableau");
  const r = etat.resultats, avance = etat.mode === "expert";
  const mobile = window.matchMedia("(max-width: 900px)").matches;
  v.innerHTML = `<div class="tableau-bord">
    <aside class="panneau-hypotheses"><details id="det-hyp" ${!mobile || !r ? "open" : ""}><summary><h2>${t("tb.hypotheses")}</h2><span class="aide">${t("tb.hypotheses_note")}</span></summary>
      <p class="exemple-type" id="exemple-type" ${estExempleType() ? "" : "hidden"}>${t("tb.exemple_type")}</p>
      <div class="champs-colonne" id="champs-tableau"></div>
      <div class="pied-panneau"><p class="signal-modifie" ${etat.modifie ? "" : "hidden"}>${t("tb.modifie")}</p><div id="lancer-tableau"></div>
      <a href="#simulation" class="lien-fleche">${t("tb.tous_parametres")}</a></div></details></aside>
    <div class="resultats">
      <div class="tete-vue"><h1>${t("tb.titre")}</h1>
        ${r ? `<div class="actions"><button type="button" class="btn secondaire petit" id="res-enregistrer">${t("res.enregistrer")}</button>
        <button type="button" class="btn secondaire petit" id="res-rapport">${t("res.exporter")}</button>
        <button type="button" class="btn petit" id="res-rapport-court">${t("res.exporter_court")}</button></div>` : ""}</div>
      ${r && r.couverture_theorique ? `<p class="avertissement" style="margin:0 0 16px"><b>${t("couv.theorique.titre")}</b>${t("couv.theorique")}</p>` : ""}
      <section class="hero" id="hero"><div class="hero-texte" id="hero-texte"></div>
        <div class="hero-graphe"><div class="graphe-entete"><h3>${t("res.g.capital")}</h3><span>${t("tb.g.capital.leg")}</span></div><div id="g-capital"></div></div></section>
      <section class="question"><h2><span class="num">1</span>${t("tb.q1")}</h2><div id="q-situation"></div></section>
      <section class="question"><h2><span class="num">2</span>${t("tb.q2")}</h2><div id="q-risque"></div></section>
      <section class="question"><h2><span class="num">3</span>${t("tb.q3")}</h2>
        <p class="phrase fort" id="q3-inverse"></p>
        <div class="explorateur">
          <label for="choc-direct"><span>${t("tb.choc_question")}</span><b id="choc-val"></b></label>
          <input type="range" id="choc-direct" class="curseur large" min="-90" max="200" step="5">
          <div class="graduations"><span>-90 %</span><span>0</span><span>+200 %</span></div>
          <div class="chiffres" id="q3-direct"></div>
        </div>
        <div id="q3-table"></div>
        <a class="lien-fleche" href="#analyse/stress">${t("tb.voir_stress")}</a></section>
      <section class="question"><h2><span class="num">4</span>${t("tb.q4")}</h2><div id="q-pistes"></div></section>
      <div id="q-detail"></div>
    </div></div>`;
  const champs = $("champs-tableau");
  [...CHAMPS_TABLEAU, ...(avance ? CHAMPS_TABLEAU_AVANCE : [])].forEach((id) => {
    const c = champ(PAR_ID[id], { curseur: true });
    if (c) champs.appendChild(c);
  });
  $("lancer-tableau").appendChild(boutonLancer(t(r ? "tb.relancer" : "assistant.lancer"), "btn accent large"));
  const choc = $("choc-direct");
  choc.value = etat.params.choc_direct;
  $("choc-val").textContent = signePct(etat.params.choc_direct / 100);
  choc.addEventListener("input", () => {
    etat.params.choc_direct = Number(choc.value);
    $("choc-val").textContent = signePct(etat.params.choc_direct / 100);
    enregistrerBrouillon(); etat.apercuChocSeul = etat.apercuChocSeul !== false; planifierApercu();
  });
  // Sur ordinateur, le panneau d'hypothèses reste ouvert ; il ne se replie que sur mobile.
  const detHyp = $("det-hyp"), large = window.matchMedia("(min-width: 901px)");
  const ouvrirSiLarge = () => { if (large.matches) detHyp.open = true; };
  ouvrirSiLarge();
  large.addEventListener ? large.addEventListener("change", ouvrirSiLarge) : null;
  detHyp.querySelector("summary").addEventListener("click", (ev) => { if (large.matches) ev.preventDefault(); });
  majSituation();
  majDonneesTableau();
  if (!r) {
    $("q-pistes").innerHTML = squelette(3);
    return;
  }
  $("res-rapport").addEventListener("click", exporterRapport);
  $("res-rapport-court").addEventListener("click", exporterRapportCourt);
  $("res-enregistrer").addEventListener("click", enregistrerSimulation);
  const s = r.synthese, E = s.exercices.length, P = etat.parametresResultats;
  $("q-pistes").innerHTML = `<ul class="pistes">${pistes(r).map(([o, txt]) => `<li><a href="#analyse/${o}"><span>${txt}</span><span class="vers">${t("onglet." + o)} →</span></a></li>`).join("")}</ul>
    <p class="aide" style="margin:8px 0 0">${t(etat.modifie ? "tb.pistes_note_ancien" : "tb.pistes_note")}</p>`;
  $("q-detail").innerHTML = `
    <details class="repli" ${avance ? "open" : ""}><summary>${t("tb.det.synthese")}</summary>
      <div class="carte synthese">${resumeTexte(r).map((x) => `<p>${x}</p>`).join("")}<p class="aide" style="margin:0">${t("res.synthese.avert")}</p></div>
      <div class="carte explications" style="margin-top:12px"><h3>${t("res.lire")}</h3><ul>${explications(r).map((x) => `<li>${x}</li>`).join("")}</ul></div></details>
    <details class="repli" ${avance ? "open" : ""}><summary>${t("tb.det.distributions")}</summary>
      <div class="carte graphe"><div class="graphe-entete"><h3>${t("res.g.cours")}</h3><span>${t("res.g.cours.leg")}</span></div><div id="g-cours"></div></div>
      <div class="carte graphe" style="margin-top:16px"><div class="graphe-entete"><h3>${t("res.g.resultat")}</h3>
        <label class="aide">${t("res.exercice")} <select id="annee-histo" style="width:auto;min-height:34px;padding:4px 8px">${s.exercices.map((a, i) => `<option value="${i}">${a}</option>`).join("")}</select></label></div>
        <div id="g-resultat"></div><p class="aide" id="g-resultat-note" style="margin:8px 0 0"></p></div>
      <div class="tableau" style="margin-top:16px"><table class="donnees"><thead><tr><th scope="col">${t("tb.quantiles")}</th>${s.exercices.map((a) => `<th scope="col">${a}</th>`).join("")}</tr></thead><tbody>
        ${["5", "25", "50", "75", "95"].map((q) => `<tr><td>${t("tb.marge_q", { q })}</td>${s.marge_quantiles[q].map((x) => `<td class="${x < 0 ? "negatif" : ""}">${compact(x)}</td>`).join("")}</tr>`).join("")}
      </tbody></table></div></details>
    <details class="repli" ${avance ? "open" : ""}><summary>${t("res.repli.ouverture")}</summary><div class="tableau">${tableOuverture(r.situation_initiale)}</div></details>`;
  // Les graphiques des sections repliées sont dessinés à l'ouverture (ECharts a besoin d'une largeur).
  const dessinerDistributions = () => {
    if ($("g-cours").dataset.fait) return;
    $("g-cours").dataset.fait = "1";
    const qTot = P.lots.reduce((x, [q]) => x + Number(q), 0);
    const coutMoyen = qTot > 0 ? P.lots.reduce((x, [q, c]) => x + q * c, 0) / qTot : 0;
    grapheEventail($("g-cours"), r.eventail_cours, {
      log: true, libelle: t("res.g.cours"), format: compact, etiquettesX: (i) => libelleAnnee(i, E),
      lignes: [{ valeur: coutMoyen, couleur: COULEURS.nuit, texte: t("tb.prix_revient"), pointille: true }],
      infobulle: (i) => bulleQuantiles(r.eventail_cours, i, moisTexte(i), euros),
    });
    const sel = $("annee-histo");
    sel.value = String(etat.anneeHisto);
    const histo = () => {
      etat.anneeHisto = Number(sel.value);
      const h = r.histogrammes_resultat_btc[etat.anneeHisto];
      grapheHistogramme($("g-resultat"), h, { libelle: t("res.g.resultat"), format: compact });
      $("g-resultat-note").textContent = t("res.zero", { p: pct(h.part_zero) });
    };
    sel.addEventListener("change", histo);
    histo();
  };
  const det = $("q-detail").querySelectorAll("details")[1];
  if (det.open) dessinerDistributions();
  det.addEventListener("toggle", () => { if (det.open) dessinerDistributions(); });
}

/* Données affichées dans la vue d'ensemble : l'aperçu instantané si les hypothèses ont changé depuis
   le dernier calcul complet, sinon le calcul complet. Même moteur dans les deux cas. */
function donneesTableau() {
  const r = etat.resultats, a = etat.apercu;
  if (a && (etat.modifie || !r)) {
    return { apercu: true, n: a.n_trajectoires, minimum: a.minimum_amf, seuil: a.seuil_liquide, pMin: a.proba_sous_minimum,
      margeMed: a.marge_mediane_fin, margeP5: a.marge_min_p5, pVente: a.proba_vente_forcee, dd95: a.drawdown_p95, ddMed: a.drawdown_median,
      fp: a.fonds_propres, stress: a.stress, inverse: a.inverse, E: a.fonds_propres["50"].length - 1, histo: a.histogramme_marge_min, dp: a.double_peine };
  }
  if (!r) return null;
  const s = r.synthese, E = s.exercices.length;
  return { apercu: false, n: s.n_trajectoires, minimum: s.minimum_amf, seuil: s.seuil_liquide, pMin: s.proba_sous_minimum,
    margeMed: s.marge_quantiles["50"][E - 1], margeP5: s.marge_min_quantiles[0], pVente: s.proba_vente_forcee,
    dd95: s.drawdown_tresorerie_quantiles[1], ddMed: s.drawdown_tresorerie_quantiles[0], fp: r.fonds_propres,
    stress: etat.stress && etat.stress.scenarios, inverse: etat.inverse && etat.inverse.seuils, E, histo: r.histogramme_marge_min, dp: r.double_peine };
}
function majDonneesTableau() {
  if (!$("hero")) return;
  const d = donneesTableau();
  if (!d) {
    $("hero-texte").innerHTML = `<div class="squelette-hero">${squelette(1, "titre")}${squelette(3, "chiffre")}</div>`;
    $("g-capital").innerHTML = squelette(1, "graphe");
    $("q-risque").innerHTML = squelette(3, "chiffre") + squelette(1, "graphe");
    $("q3-inverse").innerHTML = squelette(1);
    $("q3-table").innerHTML = squelette(3);
    majDirect();
    return;
  }
  const niv = niveau("proba", d.pMin);
  const bas = d.inverse && d.inverse.minimum.baisse, haut = d.inverse && d.inverse.minimum.hausse;
  const phrase = !d.inverse ? "" : bas ? t("hero.seuil", { c: pct(-bas.choc, 0), p: compact(bas.cours) }) : t("hero.resiste");
  $("hero").className = "hero " + niv;
  $("hero-texte").innerHTML = `<p class="sur-titre">${estExempleType() ? `<span class="etiquette-fictif">${t("tb.exemple_court")}</span>` : ""}${d.apercu ? `<span class="pastille-direct"></span>${t("hero.apercu", { n: nombre(d.n) })}` : t("hero.complet", { n: nombre(d.n), e: d.E })}</p>
    <h2 class="hero-phrase">${phrase}</h2>
    <div class="hero-chiffres">
      <div><span class="valeur">${bas ? "-" + pct(-bas.choc, 0) : t("hero.aucun")}</span><span class="etiquette">${t(bas ? "hero.l.seuil" : "hero.l.seuil_aucun")}</span></div>
      <div class="${niv}"><span class="valeur">${proba(d.pMin, d.n)}</span><span class="etiquette">${t("hero.l.pmin", { e: d.E })}</span></div>
      <div class="${niveau("proba", d.pVente)}"><span class="valeur">${proba(d.pVente, d.n)}</span><span class="etiquette">${t("hero.l.pvente")}</span></div>
    </div>
    ${blocDoublePeine(d)}
    ${haut ? `<p class="hero-note">${t("tb.inv_hausse", { c: pct(haut.choc, 0) })}</p>` : ""}`;
  grapheEventail($("g-capital"), d.fp, {
    libelle: t("res.g.capital"), format: compact, etiquettesX: (i) => String(ANNEE + i), hauteur: 250,
    couleurs: [COULEURS.bleuClair, "#B7C7E0", COULEURS.nuit],
    lignes: [{ valeur: d.minimum, couleur: COULEURS.rouge, texte: t("info.minimum"), dessous: true, epaisseur: 2 },
             { valeur: d.seuil, couleur: COULEURS.orange, texte: "130 %", pointille: true }],
    infobulle: (i) => bulleQuantiles(d.fp, i, "31/12/" + (ANNEE + i), euros),
  });
  if (!$("q2-kpis")) $("q-risque").innerHTML = `<div class="risque trois" id="q2-kpis"></div>
    <div class="graphe"><div class="graphe-entete"><h3>${t("res.g.risque")}</h3><span>${t("res.g.risque.leg")}</span></div><div id="g-marge-min"></div></div>`;
  $("q2-kpis").innerHTML = `
      ${secondaire("res.kpi.marge", compact(d.margeMed), t("tb.marge_txt2"), niveau("marge", { med: d.margeMed, p5: d.margeP5 }, d.minimum))}
      ${secondaire("tb.k.point_bas", compact(d.margeP5), t("tb.point_bas_txt"), d.margeP5 < 0 ? "eleve" : d.margeP5 < 0.3 * d.minimum ? "modere" : "faible")}
      ${secondaire("res.kpi.drawdown", pct(d.dd95, 0), t("tb.dd_txt", { med: pct(d.ddMed, 0) }), niveau("dd", d.dd95))}`;
  if (d.histo) grapheHistogramme($("g-marge-min"), d.histo, {
    libelle: t("res.g.risque"), format: compact, seuil: { valeur: 0, texte: t("info.minimum") }, hauteur: 220,
    couleur: (a, z) => (z <= 0 ? COULEURS.rouge : a < 0.3 * d.minimum ? COULEURS.orange : COULEURS.turquoise),
  });
  const inv = d.inverse;
  $("q3-inverse").textContent = !inv ? "" : (bas ? t("tb.inv_seuil", { c: pct(-bas.choc, 0), p: euros(bas.cours) }) : t("tb.inv_jamais"))
    + (inv.vente_forcee.baisse ? " " + t("tb.inv_vente", { c: pct(-inv.vente_forcee.baisse.choc, 0) }) : "");
  const st = d.stress;
  const ligneSc = (n) => st && st[n] ? `<tr><td>${t("stress." + n)}</td><td>${st[n].creux != null ? pct(st[n].creux, 0) + " → " : ""}${signePct(st[n].choc)}</td><td>${compact(st[n].provision)}</td>
    <td>${compact(st[n].fonds_propres_reglementaires)}</td><td class="${st[n].marge_reglementaire < 0 ? "negatif" : ""}">${compact(st[n].marge_reglementaire)}</td><td>${st[n].btc_vendus > 0 ? nombre(st[n].btc_vendus, 2) + " BTC" : "—"}</td></tr>` : "";
  $("q3-table").innerHTML = `<div class="tableau leger"><table class="donnees"><thead><tr><th scope="col">${t("tb.scenario")}</th><th scope="col">${t("stress.l.choc")}</th><th scope="col">${t("stress.l.provision")}</th><th scope="col">${t("rapc.fpr")}</th><th scope="col">${t("rapc.marge")}</th><th scope="col">${t("stress.l.btc_vendus")}</th></tr></thead>
    <tbody>${["severe", "krach_reprise", "extreme"].map(ligneSc).join("")}</tbody></table></div>`;
  majDirect();
}
/* Double peine : les revenus de la société baissent avec le bitcoin. On montre l'effet de ce lien
   (mêmes trajectoires, part liée ramenée à 0) pour qu'il soit visible et pas noyé dans le résultat. */
function blocDoublePeine(d) {
  const dp = d.dp;
  if (!dp) return "";
  const seuil = (x) => (x.seuil != null ? "-" + pct(-x.seuil, 0) : t("hero.dp.aucun"));
  return `<div class="hero-dp"><span class="badge">${t("hero.dp.titre")}</span>
    <span>${t("hero.dp.texte", { l: pct(dp.part, 0) })}</span>
    <table><thead><tr><th></th><th>${t("hero.dp.sans")}</th><th>${t("hero.dp.avec", { l: pct(dp.part, 0) })}</th></tr></thead><tbody>
      <tr><td>${t("hero.dp.seuil")}</td><td>${seuil(dp.sans)}</td><td class="fort">${seuil(dp.avec)}</td></tr>
      <tr><td>${t("hero.dp.pmin")}</td><td>${proba(dp.sans.proba_sous_minimum, d.n)}</td><td class="fort">${proba(dp.avec.proba_sous_minimum, d.n)}</td></tr>
    </tbody></table></div>`;
}
function majDirect() {
  const box = $("q3-direct");
  if (!box) return;
  const x = etat.apercu && etat.apercu.stress && etat.apercu.stress.direct;
  if (!x) { box.innerHTML = squelette(4, "chiffre"); return; }
  box.innerHTML = chiffre("tb.d.cours", compact(x.cours_final), "")
    + chiffre("stress.l.provision", compact(x.provision), "")
    + chiffre("stress.l.fonds_propres_reglementaires", compact(x.fonds_propres_reglementaires), "")
    + chiffre("tb.d.marge", compact(x.marge_reglementaire), x.btc_vendus > 0 ? t("tb.d.ventes", { q: nombre(x.btc_vendus, 2) }) : t("tb.d.sans_vente"), x.marge_reglementaire < 0 ? "negatif" : "");
}
const signePct = (v) => (v > 0 ? "+" : "") + pct(v, 0);
function squelette(n = 1, forme = "ligne") {
  return `<div class="squelettes ${forme}" aria-hidden="true">${Array.from({ length: n }, () => `<span class="squelette"></span>`).join("")}</div>`;
}

/* ---------- Aperçu instantané : à chaque changement, le moteur recalcule sur 1 000 trajectoires ---------- */
let minuterieApercu = null, apercuEnCours = false, apercuEnAttente = false;
function planifierApercu(immediat = false) {
  clearTimeout(minuterieApercu);
  minuterieApercu = setTimeout(executerApercu, immediat ? 0 : 180);
}
async function executerApercu() {
  if (!etat.pret || etat.calcul || apercuEnCours) { apercuEnAttente = true; return; }
  let p;
  try { p = parametresMoteur(); } catch (_) { return; }
  apercuEnCours = true; apercuEnAttente = false;
  try {
    const chocSeul = etat.apercuChocSeul === true && etat.apercu;
    etat.apercuChocSeul = undefined;
    etat.apercu = await appeler("apercu", { ...p, choc_direct: Number(etat.params.choc_direct) / 100 });
    if (etat.vue === "tableau") { if (chocSeul) majDirect(); else majDonneesTableau(); }
  } catch (_) { /* paramètres incomplets pendant la saisie */ }
  finally {
    apercuEnCours = false;
    if (apercuEnAttente) planifierApercu(true);
  }
}

/* ---------- Champs : montants lisibles et curseurs ---------- */
const CURSEURS = { capitaux_propres: [0, 20e6, 50e3], frais_generaux: [0, 10e6, 50e3], encours_geres: [0, 20e9, 50e6], tresorerie_eur: [0, 10e6, 10e3],
  cours_depart: [5e3, 250e3, 500], resultat_hors_btc: [-2e6, 5e6, 10e3], deductions_prudentielles: [0, 5e6, 10e3], part_revenus_btc: [0, 100, 5] };
/* Montants qui couvrent plusieurs ordres de grandeur : curseur logarithmique (400 M€ se règle aussi bien que 4 Md€).
   Position 0 = 0 € ; ensuite, de bas à haut sur une échelle logarithmique, valeur arrondie à deux chiffres significatifs. */
const CURSEURS_LOG = { capitaux_propres: [100e3, 50e6], frais_generaux: [100e3, 20e6], encours_geres: [10e6, 50e9], tresorerie_eur: [10e3, 20e6] };
const arrondi2 = (v) => { if (v <= 0) return 0; const m = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.round(v / m) * m; };
function echelleCurseur(id, valeur) {
  const lg = CURSEURS_LOG[id];
  if (!lg) {
    const b = CURSEURS[id];
    return { min: b[0], max: Math.max(b[1], valeur), pas: b[2], vers: (v) => v, depuis: (x) => x };
  }
  const [bas, haut] = lg, N = 1000, r = Math.log(haut / bas);
  return { min: 0, max: N, pas: 1,
    vers: (v) => (v <= 0 ? 0 : Math.max(1, Math.min(N, Math.round(1 + (N - 1) * Math.log(Math.max(v, bas) / bas) / r)))),
    depuis: (x) => (x <= 0 ? 0 : arrondi2(bas * Math.exp(r * (x - 1) / (N - 1)))) };
}
/* Probabilité lisible : avec n trajectoires, « 0 % » veut dire « moins de 1 sur n ». */
const proba = (p, n) => (p === 0 && n ? "< " + pct(Math.max(1 / n, 0.001), 1) : pct(p));
function lireMontant(texte) {
  let s = String(texte).trim().toLowerCase().replace(/[\s\u202f\u00a0€]/g, "");
  let m = 1;
  if (/(md|mds|bn)$/.test(s)) { m = 1e9; s = s.replace(/(md|mds|bn)$/, ""); }
  else if (/m$/.test(s)) { m = 1e6; s = s.slice(0, -1); }
  else if (/k$/.test(s)) { m = 1e3; s = s.slice(0, -1); }
  s = s.replace(",", ".");
  if (s === "" || s === "-") return NaN;
  const v = Number(s);
  return isFinite(v) ? v * m : NaN;
}
const montantTexte = (v) => (v === "" || v == null || !isFinite(Number(v)) ? "" : new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(Number(v)));

function secondaire(cle, valeur, texte, niv) {
  return `<div class="kpi-secondaire ${niv}"><span class="etiquette">${t(cle)}</span><span class="valeur">${valeur}</span><span class="texte"><i class="pastille" aria-hidden="true"></i>${t("res.niveau." + niv)} · ${texte}</span></div>`;
}

/* ---------- Analyse des risques : cinq onglets ---------- */
function rendreAnalyse() {
  const v = $("vue-analyse");
  v.innerHTML = `<div class="tete-vue"><h1>${t("nav.analyse")}</h1></div>
    <div class="onglets" role="tablist">${ONGLETS.map((o) => `<a role="tab" href="#analyse/${o}" aria-selected="${o === etat.onglet}">${t("onglet." + o)}</a>`).join("")}</div>
    <p class="hero-onglet" id="hero-onglet"></p>
    <div class="panneau" role="tabpanel" id="vue-${etat.onglet}"></div>`;
  ({ stress: rendreStress, sensibilite: rendreSensibilite, liquidite: rendreLiquidite, couverture: rendreCouverture, politiques: rendrePolitiques })[etat.onglet]();
  const h = heroOnglet(etat.onglet);
  $("hero-onglet").innerHTML = h;
  $("hero-onglet").hidden = !h;
  if (etat.mode !== "expert") replierTableaux($("vue-" + etat.onglet));
  // Hypothèses modifiées depuis le dernier calcul complet : l'analyse se met à jour toute seule.
  if (etat.modifie && etat.pret && !etat.calcul) {
    $("hero-onglet").hidden = false;
    $("hero-onglet").innerHTML = `<span class="pastille-direct"></span>${t("ana.maj")}`;
    lancerTout(true);
  }
}
/* En mode Simplifié, le graphique suffit : les tableaux détaillés restent à un clic. */
function replierTableaux(racine) {
  if (!racine) return;
  racine.querySelectorAll(".tableau").forEach((tb) => {
    if (tb.closest("details") || !tb.querySelector("table")) return;
    const det = document.createElement("details");
    det.className = "repli repli-tableau";
    det.innerHTML = `<summary>${t("ana.voir_tableau")}</summary>`;
    tb.replaceWith(det);
    det.appendChild(tb);
  });
}
function heroOnglet(o) {
  const r = etat.resultats;
  try {
    if (o === "stress" && etat.stress) {
      const sc = etat.stress.scenarios, noms = Object.keys(sc);
      const pire = noms.reduce((a, b) => (sc[a].marge_reglementaire <= sc[b].marge_reglementaire ? a : b));
      return t("hero.stress", { s: t("stress." + pire), m: compact(sc[pire].marge_reglementaire) });
    }
    if (o === "sensibilite" && etat.sensibilite) {
      const m = etat.sensibilite, j = m.chocs.indexOf(Math.min(...m.chocs));
      let max = null;
      m.allocations.forEach((a, i) => { if (m.marge[i][j] >= 0) max = a; });
      return max != null ? t("hero.sens", { a: pct(max, 0), c: pct(-m.chocs[j], 0) }) : t("hero.sens_aucune", { c: pct(-m.chocs[j], 0) });
    }
    if (o === "liquidite" && r) {
      return t("hero.liq", { a: pct(r.comparaison.A.proba_vente_forcee), b: pct(r.comparaison.B.proba_vente_forcee), m: nombre(r.synthese.mois_couverts_quantiles["50"][0], 1) });
    }
    if (o === "couverture" && r) {
      const P = r.protections, noms = ["aucune", "puts", "collar", "calls"];
      const meilleur = noms.reduce((a, b) => (P[a].marge_min_p5 >= P[b].marge_min_p5 ? a : b));
      const gain = P[meilleur].marge_min_p5 - P.aucune.marge_min_p5;
      return meilleur === "aucune" || gain < Math.max(10000, 0.02 * Math.abs(P.aucune.marge_min_p5)) ? t("hero.couv_aucune", { m: compact(P.aucune.marge_min_p5) })
        : t("hero.couv", { s: t("p.strategie." + meilleur), m: compact(P[meilleur].marge_min_p5), z: compact(P.aucune.marge_min_p5) });
    }
    if (o === "politiques" && etat.politiques) {
      const a = etat.politiques.politiques[0];
      return t("hero.pol", { a: pct(a.allocation, 0), r: pct(a.rendement_median), p: compact(a.perte_p5) });
    }
  } catch (_) { return ""; }
  return "";
}
function lignesLiquidite(s) {
  const mc = s.mois_couverts_quantiles, last = s.exercices.length - 1;
  return [
    [t("res.l.mois"), nombre(mc["50"][0], 1) + " → " + nombre(mc["50"][last], 1)],
    [t("res.l.mois_p5"), nombre(mc["5"][0], 1) + " → " + nombre(mc["5"][last], 1)],
    [t("res.l.vente"), pct(s.proba_vente_forcee)],
    [t("res.l.vente_impot"), pct(s.proba_vente_impot)],
    [t("res.l.vente_primes"), pct(s.proba_vente_primes_options)],
    [t("res.l.vente_collateral"), pct(s.proba_vente_collateral)],
    [t("res.l.vente_reglement"), pct(s.proba_vente_reglement_options)],
    [t("res.l.vente_exploitation"), pct(s.proba_vente_exploitation)],
    [t("res.l.vente_mediane"), euros(s.vente_forcee_mediane_si_vente)],
    [t("res.l.volontaire"), euros(s.ventes_volontaires_mediane)],
    [t("res.l.livraison"), pct(s.proba_livraison_options)],
    [t("res.l.defaut"), pct(s.proba_defaut_tresorerie)],
    [t("res.l.seuil"), pct(s.proba_sous_seuil_liquide)],
  ];
}
function rendreLiquidite() {
  const v = $("vue-liquidite");
  const r = etat.resultats;
  if (!r) { v.innerHTML = `<p class="vide">${t("res.vide")}</p>`; return; }
  const s = r.synthese, E = s.exercices.length, P = etat.parametresResultats, lecture = P.lecture_fiscale, A = r.comparaison.A, B = r.comparaison.B;
  const ab = (nom, a, b, f, ec = true) => `<tr><td>${nom}</td><td>${f(a)}</td><td>${f(b)}</td><td>${ec && a != null && b != null ? f(b - a) : "—"}</td></tr>`;
  v.innerHTML = `<p class="intro">${t("liq.intro")}</p>
    <div class="carte graphe"><div class="graphe-entete"><h2>${t("res.g.liquidite")}</h2><span>${t("res.g.liquidite.leg")}</span></div><div id="g-liquidite"></div></div>
    <p class="phrase">${resumeTexte(r)[1]}</p>
    <div class="grille g2" style="margin-top:16px">
      <div class="tableau"><table class="donnees"><caption>${t("res.t.liquidite")}</caption><tbody>${lignesLiquidite(s).map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</tbody></table>
        <p class="aide" style="padding:0 18px 14px;margin:0">${t("res.distinction")}</p></div>
      <div class="tableau"><table class="donnees"><caption>${t("res.t.ab")}</caption>
        <thead><tr><th scope="col">${t("res.t.indicateur")}</th><th scope="col">A</th><th scope="col">B</th><th scope="col">${t("res.t.ecart")}</th></tr></thead><tbody>
        ${ab(t("res.l.is_cumule"), A.impot_cumule_median, B.impot_cumule_median, compact) + ab(t("res.l.is_p95"), A.impot_cumule_p95, B.impot_cumule_p95, compact)
          + ab(t("res.l.vente"), A.proba_vente_forcee, B.proba_vente_forcee, (x) => pct(x)) + ab(t("res.l.annee"), A.annee_vente_probable, B.annee_vente_probable, (x) => x ?? "—", false)
          + ab(t("res.l.sous_min"), A.proba_sous_minimum, B.proba_sous_minimum, (x) => pct(x)) + ab(t("res.l.marge_p5"), A.marge_min_p5, B.marge_min_p5, compact)
          + ab(t("res.l.seuil"), A.proba_sous_seuil_liquide, B.proba_sous_seuil_liquide, (x) => pct(x))}</tbody></table></div>
    </div>
    <details class="repli" style="margin-top:16px" ${etat.mode === "expert" ? "open" : ""}><summary>${t("res.t.fiscal")} · ${t("p.lecture_fiscale." + lecture)}</summary>
      <div class="tableau"><table class="donnees"><thead><tr><th scope="col"></th>${s.exercices.map((a) => `<th scope="col">${a}</th>`).join("")}</tr></thead><tbody>
      ${Object.entries(r.comparaison[lecture].fiscal_median).map(([cle, val]) => `<tr class="${cle === "impot" ? "fort" : ""}"><td>${t("res.l." + cle)}</td>${val.map((x) => `<td class="${x < 0 ? "negatif" : ""}">${euros(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
  const lignesLiq = Number(P.tresorerie_minimum) > 0 ? [{ valeur: Number(P.tresorerie_minimum), couleur: COULEURS.orange, texte: t("p.tresorerie_minimum"), pointille: true }] : [{ valeur: 0, couleur: COULEURS.rouge, texte: "0 €", dessous: true }];
  grapheEventail($("g-liquidite"), r.tresorerie_mensuelle, {
    libelle: t("res.g.liquidite"), format: compact, etiquettesX: (i) => libelleAnnee(i, E), lignes: lignesLiq,
    infobulle: (i) => bulleQuantiles(r.tresorerie_mensuelle, i, moisTexte(i), euros),
  });
}

/* Synthèse rédigée à partir des chiffres calculés. */
function resumeTexte(r) {
  const s = r.synthese, E = s.exercices.length, fin = s.exercices[E - 1], P = etat.parametresResultats || etat.params;
  const marge = s.marge_quantiles["50"][E - 1], ps = s.proba_sous_minimum, pv = s.proba_vente_forcee;
  const lect = P.lecture_fiscale, autre = lect === "A" ? "B" : "A", c = r.comparaison;
  const motifs = [["impot", s.proba_vente_impot], ["options", s.proba_vente_options], ["exploitation", s.proba_vente_exploitation]].sort((a, b) => b[1] - a[1]);
  const en = LANGUE === "en";
  const motif = { impot: en ? "paying tax" : "le paiement de l'impôt", options: en ? "option payments" : "les options", exploitation: en ? "operating costs" : "l'exploitation" }[motifs[0][0]];
  const out = [];
  if (ps < 0.05) out.push(en ? `Under the central scenario, regulatory own funds remain above the estimated AMF minimum of ${euros(s.minimum_amf)}, with a median headroom of ${compact(marge)} at the end of ${fin}. Own funds fall below the minimum in ${pct(ps)} of paths.`
    : `Dans le scénario central, les fonds propres réglementaires restent au-dessus du minimum AMF estimé de ${euros(s.minimum_amf)}, avec une marge médiane de ${compact(marge)} fin ${fin}. Ils passent sous le minimum dans ${pct(ps)} des trajectoires.`);
  else out.push(en ? `Own funds fall below the estimated AMF minimum of ${euros(s.minimum_amf)} at one year-end or more in ${pct(ps)} of paths. The median headroom at the end of ${fin} is ${compact(marge)}, but severe Bitcoin declines can erase it through provisions.`
    : `Les fonds propres passent sous le minimum AMF estimé de ${euros(s.minimum_amf)} à au moins une clôture dans ${pct(ps)} des trajectoires. La marge médiane fin ${fin} est de ${compact(marge)}, mais une forte baisse du bitcoin peut l'effacer par les provisions.`);
  out.push(pv > 0 ? (en ? `Bitcoin has to be sold to meet a cash outflow in ${pct(pv)} of paths, mainly for ${motif}. Cash covers a median of ${nombre(s.mois_couverts_quantiles["50"][0], 1)} months of overheads at the end of ${s.exercices[0]}.`
      : `Une vente de bitcoin est nécessaire pour couvrir un décaissement dans ${pct(pv)} des trajectoires, surtout pour ${motif}. La trésorerie couvre en médiane ${nombre(s.mois_couverts_quantiles["50"][0], 1)} mois de frais généraux fin ${s.exercices[0]}.`)
    : (en ? `No forced Bitcoin sale occurs in any path: cash covers a median of ${nombre(s.mois_couverts_quantiles["50"][0], 1)} months of overheads at the end of ${s.exercices[0]}.`
      : `Aucune trajectoire n'impose de vendre du bitcoin : la trésorerie couvre en médiane ${nombre(s.mois_couverts_quantiles["50"][0], 1)} mois de frais généraux fin ${s.exercices[0]}.`));
  out.push(en ? `Under tax reading ${lect}, median cumulative tax is ${compact(c[lect].impot_cumule_median)}. Under reading ${autre}, it would be ${compact(c[autre].impot_cumule_median)} and the probability of a forced sale ${pct(c[autre].proba_vente_forcee)}.`
    : `En lecture fiscale ${lect}, l'IS cumulé médian est de ${compact(c[lect].impot_cumule_median)}. En lecture ${autre}, il serait de ${compact(c[autre].impot_cumule_median)} et la probabilité de vente forcée de ${pct(c[autre].proba_vente_forcee)}.`);
  const inv = etat.inverse && etat.inverse.seuils.minimum;
  if (inv) {
    const b = inv.baisse, h = inv.hausse;
    out.push(b ? (en ? `Over one year, the AMF minimum would be breached from a Bitcoin fall of ${pct(-b.choc, 0)} (price ${euros(b.cours)}).` : `Sur un an, le minimum AMF serait franchi à partir d'une baisse du bitcoin de ${pct(-b.choc, 0)} (cours de ${euros(b.cours)}).`)
      : (en ? "Over one year, no Bitcoin fall, even of 99%, breaches the AMF minimum: the opening unrealised loss is already provisioned and own funds exceed the remaining Bitcoin value." : "Sur un an, aucune baisse du bitcoin, même de 99 %, ne fait franchir le minimum AMF : la perte latente d'ouverture est déjà provisionnée et les fonds propres dépassent la valeur restante du bitcoin."));
    if (h) out.push(en ? `With the hedge applied, a rise of ${pct(h.choc, 0)} would also breach it (cash-settled calls).` : `Avec la couverture appliquée, une hausse de ${pct(h.choc, 0)} le ferait aussi franchir (calls réglés en euros).`);
  }
  out.push(en ? `In a severe case (95th percentile), total treasury falls by ${pct(s.drawdown_tresorerie_quantiles[1], 0)} from its peak.`
    : `Dans un cas sévère (95e centile), la trésorerie totale recule de ${pct(s.drawdown_tresorerie_quantiles[1], 0)} depuis son plus haut.`);
  return out;
}

/* ---------- Stress tests et sensibilité ---------- */
const ORDRE_STRESS = ["correction", "baissier", "severe", "extreme", "krach_reprise", "trou_air", "haussier", "personnalise"];
const LIGNES_STRESS = ["choc", "cours_final", "valeur_btc", "tresorerie_cloture", "valeur_portefeuille", "ecart_evaluation", "provision", "resultat_hors_btc", "resultat_comptable", "resultat_fiscal", "impot", "tresorerie_apres_is", "fonds_propres_reglementaires", "marge_reglementaire", "btc_vendus", "tresorerie_min_exercice", "mois_alerte_tresorerie", "mois_vente_forcee"];
function colonneOuverture(i) {
  return { cours_final: i.cours, valeur_btc: i.valeur_btc, tresorerie_cloture: i.tresorerie_eur, valeur_portefeuille: i.valeur_portefeuille,
    ecart_evaluation: i.valeur_btc - i.cout, provision: i.provision, fonds_propres_reglementaires: i.fonds_propres_reglementaires,
    marge_reglementaire: i.marge_reglementaire };
}
function tableStress(donnees) {
  const st = donnees.scenarios || donnees, init = donnees.initial ? colonneOuverture(donnees.initial) : null;
  const noms = ORDRE_STRESS.filter((n) => st[n]);
  const fmt = (cle, v, n) => v == null ? "—" : cle.startsWith("mois_") ? moisTexte(v) : cle === "choc" ? (n && st[n] && st[n].creux != null ? pct(st[n].creux, 0) + " → " : "") + (v > 0 ? "+" : "") + pct(v, 0) : cle === "btc_vendus" ? nombre(v, 3) : euros(v);
  const neg = (cle, v) => (cle === "marge_reglementaire" || cle === "ecart_evaluation") && v < 0 ? "negatif" : "";
  return `<table class="donnees"><caption>${t("stress.titre")}<br><span class="aide" style="font-weight:400">${t("stress.note_ouverture")}</span></caption><thead><tr><th scope="col"></th>${init ? `<th scope="col" class="ouverture">${t("stress.ouverture")}</th>` : ""}${noms.map((n) => `<th scope="col">${t("stress." + n)}</th>`).join("")}</tr></thead><tbody>
    ${LIGNES_STRESS.map((cle) => `<tr class="${cle === "marge_reglementaire" ? "fort" : ""}"><td>${t("stress.l." + cle)}</td>${init ? `<td class="ouverture ${neg(cle, init[cle])}">${fmt(cle, init[cle])}</td>` : ""}${noms.map((n) => `<td class="${neg(cle, st[n][cle])}">${fmt(cle, st[n][cle], n)}${cle === "btc_vendus" && st[n].defaut_tresorerie ? " ⚠" : ""}</td>`).join("")}</tr>`).join("")}
  </tbody></table>`;
}
/* Scénarios avec un chemin (krach puis reprise, trou d'air) : la trésorerie mois par mois, le plancher,
   la première alerte et la première vente forcée. Le contrôle des fonds propres n'a lieu qu'à la clôture ;
   la trésorerie, elle, peut manquer avant. */
function majTresorerieMois() {
  const box = $("c-treso-mois");
  if (!box) return;
  const st = etat.stress && etat.stress.scenarios;
  const noms = st ? ["krach_reprise", "trou_air"].filter((n) => st[n] && st[n].tresorerie_mois) : [];
  if (!noms.length) { box.hidden = true; return; }
  const P = etat.parametresResultats || etat.params, plancher = Number(P.tresorerie_minimum) || 0;
  grapheTresorerieMois($("g-treso-mois"), noms.map((n) => ({ nom: t("stress." + n), donnees: st[n] })), {
    plancher, libelle: t("stress.mois.titre"), format: compact, mois: (i) => moisTexte(i),
    textes: { plancher: plancher > 0 ? t("p.tresorerie_minimum") : "0 €", alerte: t("stress.mois.alerte"), vente: t("stress.mois.vente") },
  });
  $("treso-mois-texte").innerHTML = `<ul class="liste-mois">${noms.map((n) => {
    const x = st[n];
    const fin = t(x.marge_reglementaire >= 0 ? "stress.mois.fin_ok" : "stress.mois.fin_ko", { m: compact(x.marge_reglementaire) });
    const evts = x.mois_alerte_tresorerie == null ? t("stress.mois.aucune")
      : t("stress.mois.evts", { a: moisTexte(x.mois_alerte_tresorerie), v: x.mois_vente_forcee == null ? t("stress.mois.pas_vente") : moisTexte(x.mois_vente_forcee),
          q: nombre(x.btc_vendus, 2), b: compact(x.tresorerie_min_exercice) });
    return `<li><b>${t("stress." + n)}</b> · ${fin} ${evts}</li>`;
  }).join("")}</ul>`;
}
/* Cas « trou d'air » : chiffres synthétiques qui montrent une clôture au-dessus du minimum AMF
   malgré un manque de trésorerie en cours d'année. Lien direct : #cas/trou-air */
// Cours de départ figé (42 844 €) : les chiffres du cas restent identiques quand l'historique est mis à jour.
const CAS_TROU_AIR = { tresorerie_eur: 150000, tresorerie_minimum: 100000, part_revenus_btc: 60, capitaux_propres: 1500000, n_exercices: "1", cours_depart: 42844 };
async function chargerCasTrouAir() {
  etat.params = { ...DEFAUTS, lots: DEFAUTS.lots.map((l) => [...l]), modele: etat.params.modele, ...CAS_TROU_AIR };
  enregistrerBrouillon();
  etat.resultats = null; etat.modifie = false;
  history.replaceState(null, "", "#analyse/stress");
  afficherVue("analyse/stress");
  const lancer = () => { if (etat.resultats) return; if (etat.pret && !etat.calcul) lancerTout(true); else setTimeout(lancer, 300); };
  lancer();
}
function rendreStress() {
  const v = $("vue-stress");
  v.innerHTML = `<p class="intro">${t("stress.intro")}</p>
    <div class="actions" style="margin-bottom:16px"><label class="champ" style="max-width:220px"><span>${t("stress.perso")}</span><input type="number" id="choc-perso" step="5" min="-95"></label>
    <button type="button" class="btn accent" id="stress-lancer" style="align-self:flex-end">${t("stress.lancer")}</button></div>
    <div class="carte graphe" style="margin-bottom:16px"><div class="graphe-entete"><h2 style="margin:0">${t("ana.g.stress")}</h2><span>${t("ana.g.stress.leg")}</span></div><div id="g-stress"></div></div>
    <div class="tableau" id="t-stress" style="margin-bottom:24px"></div>
    <div class="carte graphe" style="margin-bottom:24px" id="c-treso-mois"><div class="graphe-entete"><h2 style="margin:0">${t("stress.mois.titre")}</h2><span>${t("stress.mois.leg")}</span></div>
      <div id="g-treso-mois"></div><div id="treso-mois-texte"></div><p class="aide" style="margin:8px 0 0">${t("stress.mois.regle")}</p></div>
    <div class="carte" style="margin-bottom:24px" id="c-inverse"></div>
    <details class="repli" ${etat.mode === "expert" ? "open" : ""}><summary>${t("jr.titre")}</summary><div class="carte" id="c-journal"></div></details>`;
  rendreInverse(); rendreJournal();
  const ip = $("choc-perso");
  ip.value = etat.params.choc_perso;
  ip.addEventListener("input", () => { etat.params.choc_perso = ip.value === "" ? "" : Number(ip.value); enregistrerBrouillon(); });
  const b = $("stress-lancer");
  b.disabled = !etat.pret || etat.calcul;
  b.addEventListener("click", async () => {
    let p; try { p = parametresMoteur(); } catch (e) { afficherEtat(e.message, true); return; }
    b.disabled = true;
    try {
      afficherEtat(`${t("etat.calcul")} : ${t("etape.stress")}`, false, 0.3);
      etat.stress = await appeler("stress", p);
      etat.inverse = await appeler("inverse", p);
      afficherEtat(`${t("etat.calcul")} : ${t("etape.sensibilite")}`, false, 0.7);
      etat.sensibilite = await appeler("sensibilite", p);
      afficherEtat("");
      rendreAnalyse();
    } catch (e) { afficherEtat(t("etat.erreur") + e.message, true); } finally { b.disabled = false; }
  });
  $("t-stress").innerHTML = etat.stress ? tableStress(etat.stress) : `<p class="vide" style="padding:20px;margin:0">${t("res.vide")}</p>`;
  majTresorerieMois();
  if (etat.stress) {
    const st = etat.stress.scenarios, noms = ORDRE_STRESS.filter((n) => st[n]);
    const minimum = etat.exigence ? etat.exigence.minimum : 0;
    grapheBarres($("g-stress"), { horizontal: true, etiquettes: true, libelle: t("ana.g.stress"), format: compact,
      categories: noms.map((n) => t("stress." + n)),
      series: [{ valeurs: noms.map((n) => st[n].marge_reglementaire), couleur: (v) => (v < 0 ? COULEURS.rouge : v < 0.3 * minimum ? COULEURS.orange : COULEURS.turquoise) }],
      repere: { valeur: 0, texte: t("info.minimum") } });
  } else $("g-stress").closest(".carte").hidden = true;
}
function rendreSensibilite() {
  const v = $("vue-sensibilite");
  v.innerHTML = `<p class="intro">${t("sens.intro")}</p><div class="carte"><div class="graphe-entete"><h2 style="margin:0">${t("stress.matrice")}</h2>
      <div class="bascule" role="group"><button type="button" data-matrice="marge">${t("stress.vue.marge")}</button><button type="button" data-matrice="besoin">${t("stress.vue.besoin")}</button></div></div>
      <p class="aide" id="matrice-intro"></p><div id="matrice" style="overflow-x:auto"></div><p class="aide" id="matrice-legende" style="margin:8px 0 0"></p></div>`;
  document.querySelectorAll("[data-matrice]").forEach((x) => {
    x.setAttribute("aria-pressed", x.dataset.matrice === etat.vueMatrice);
    x.addEventListener("click", () => { etat.vueMatrice = x.dataset.matrice; rendreSensibilite(); });
  });
  const m = etat.sensibilite;
  if (!m) { $("matrice").innerHTML = `<p class="vide">${t("res.vide")}</p>`; return; }
  const minimum = etat.exigence ? etat.exigence.minimum : (etat.resultats ? etat.resultats.synthese.minimum_amf : 0);
  $("matrice-intro").textContent = t("stress.matrice.intro", { t: euros(m.tresorerie_totale), a: pct(m.allocation_actuelle, 0) });
  const lignes = m.allocations.map((a) => pct(a, 0));
  const cols = m.chocs.map((c) => (c > 0 ? "+" : "") + pct(c, 0));
  if (etat.vueMatrice === "marge" && window.echarts) {
    grapheChaleur($("matrice"), { lignes, colonnes: cols, valeurs: m.marge, format: compact, libelle: t("stress.vue.marge"),
      nomX: t("stress.variation"), nomY: t("stress.allocation") });
    $("matrice-legende").textContent = t("stress.legende.marge");
  } else if (etat.vueMatrice === "marge") {
    carteChaleur($("matrice"), lignes, cols, m.marge,
      (v) => v < 0 ? { fond: "#F4CFCB", texte: "#7A1810" } : v < 0.3 * minimum ? { fond: "#FBE3C7", texte: "#6E3A07" } : { fond: "#DDF1F0", texte: "#0B4F50" },
      (v) => compact(v), { libelle: t("stress.vue.marge"), coin: `${t("stress.allocation")} \\ ${t("stress.variation")}` });
    $("matrice-legende").textContent = t("stress.legende.marge");
  } else {
    carteChaleur($("matrice"), lignes, cols, m.besoin_liquidite,
      (v, i, j) => m.defaut[i][j] ? { fond: "#F4CFCB", texte: "#7A1810" } : v > 0 ? { fond: "#FBE3C7", texte: "#6E3A07" } : { fond: "#F1F3F6", texte: "#3B4556" },
      (v, i, j) => m.defaut[i][j] ? t("stress.defaut") : compact(v), { libelle: t("stress.vue.besoin"), coin: `${t("stress.allocation")} \\ ${t("stress.variation")}` });
    $("matrice-legende").textContent = t("stress.legende.besoin");
  }
}

/* ---------- Couverture ---------- */
function rendreCouverture() {
  const v = $("vue-couverture");
  v.innerHTML = `<p class="intro">${t("couv.intro")}</p>`;
  const col = document.createElement("div"); col.className = "deux-col";
  const principal = document.createElement("div"); principal.className = "principal";
  const cote = document.createElement("aside"); cote.className = "cote";
  principal.innerHTML = `<div class="carte graphe"><div class="graphe-entete"><h2 style="margin:0">${t("couv.profil")}</h2><span id="prime-texte"></span></div>
      <div id="g-profil"></div><div class="legende"><span><span class="puce" style="background:#8D96A6"></span>${t("couv.seul")}</span><span><span class="puce" style="background:${COULEURS.turquoise}"></span>${t("couv.avec")}</span></div></div>
    <div class="carte graphe" id="c-g-protections"><div class="graphe-entete"><h2 style="margin:0">${t("ana.g.couv")}</h2><span>${t("ana.g.couv.leg")}</span></div><div id="g-protections"></div></div>
    <div class="tableau" id="t-protections"></div>
    <details class="repli" ${etat.mode === "expert" ? "open" : ""}><summary>${t("dec.repli")}</summary><div class="tableau" id="t-decomposition"></div></details>
    <details class="repli" ${etat.mode === "expert" || etat.optimisation ? "open" : ""}><summary>${t("opt.titre")}</summary><div class="carte" id="c-optimisation"></div></details>
    ${etat.params.couverture_documentee && etat.params.comptabilite_couverture ? `<div class="avertissement"><b>${t("couv.theorique.titre")}</b>${t("couv.theorique")}</div>` : ""}
    <div class="avertissement"><b>${t("couv.avert.titre")}</b>${t("couv.avert")}</div>`;
  const fs = document.createElement("fieldset");
  fs.innerHTML = `<legend>${t("cat.couverture")}</legend>`;
  SCHEMA.filter((f) => f.cat === "couverture").forEach((f) => { const c = champ(f); if (c) fs.appendChild(c); });
  cote.appendChild(fs);
  const b = boutonLancer(t("couv.comparer"));
  cote.appendChild(b);
  col.append(principal, cote);
  v.appendChild(col);
  majProfil();
  const r = etat.resultats;
  if (!r) { $("t-protections").innerHTML = `<p style="padding:20px;margin:0">${t("res.vide")}</p>`; $("c-g-protections").hidden = true; return; }
  const P = r.protections, cols = ["aucune", "puts", "collar", "calls"];
  grapheBarres($("g-protections"), { etiquettes: true, libelle: t("ana.g.couv"), format: compact, hauteur: 260,
    categories: cols.map((c) => t("p.strategie." + c)),
    series: [{ valeurs: cols.map((c) => P[c].marge_min_p5), couleur: (v) => (v < 0 ? COULEURS.rouge : COULEURS.nuit) }],
    repere: { valeur: 0, texte: t("info.minimum") } });
  const f = { proba_sous_minimum: (x) => pct(x), marge_min_p5: compact, provision_max_p95: compact, proba_vente_forcee: (x) => pct(x), proba_vente_forcee_B: (x) => pct(x),
    proba_vente_reglement_options: (x) => pct(x), proba_livraison_options: (x) => pct(x),
    prime_nette_par_an: euros, frais_par_an: euros, hausse_abandonnee_mediane: euros, drawdown_tresorerie_p95: (x) => pct(x, 0) };
  $("t-protections").innerHTML = `<table class="donnees"><caption>${t("couv.t.titre")}</caption><thead><tr><th scope="col"></th>${cols.map((c) => `<th scope="col">${t("p.strategie." + c)}</th>`).join("")}</tr></thead>
    <tbody>${Object.keys(f).map((cle) => `<tr><td>${t("couv.l." + cle)}</td>${cols.map((c) => `<td>${f[cle](P[c][cle])}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <p class="aide" style="padding:0 18px 14px;margin:0">${t("couv.reglement_note", { r: t("p.reglement." + (etat.parametresResultats.reglement || "especes")) })}</p>`;
  rendreDecomposition(P, cols);
  rendreOptimisation();
}
let minuterieProfil = null;
function majProfil() {
  const box = $("g-profil");
  if (!box) return;
  clearTimeout(minuterieProfil);
  minuterieProfil = setTimeout(async () => {
    const p = etat.params;
    const c = { strategie: p.strategie, k_put: Number(p.k_put) / 100, k_call: Number(p.k_call) / 100 };
    let prime = 0, frais = 0;
    if (etat.pret && p.strategie !== "aucune") {
      try { const x = await appeler("primes", parametresMoteur()); prime = x.prime; frais = x.frais; } catch (_) { /* paramètres incomplets */ }
    }
    grapheProfil(box, c, prime, frais, { libelle: t("couv.profil"), axe: LANGUE === "en" ? "Price at expiry, % of opening price" : "Cours à l'échéance, en % du cours d'ouverture" });
    $("prime-texte").textContent = p.strategie === "aucune" ? "" : t(prime >= 0 ? "couv.prime.payee" : "couv.prime.recue", { p: pct(Math.abs(prime)) });
  }, 150);
}

/* ---------- Méthodologie ---------- */
etat.filtreMeth = "tous";
function rendreMethodologie() {
  const v = $("vue-methodologie");
  const types = ["officiel", "hypothese", "fiscal", "simplification"];
  const garde = (r) => etat.filtreMeth === "tous" || r.type === etat.filtreMeth;
  const sections = METHODOLOGIE.map((sec) => ({ ...sec, regles: sec.regles.filter(garde) })).filter((sec) => sec.regles.length);
  const formules = FORMULES.filter(garde);
  v.innerHTML = `<div class="tete-vue"><div><h1>${t("meth.titre")}</h1><p class="intro">${t("meth.intro")}</p></div></div>
    <div class="sommaire"><button type="button" data-aller="meth-regles">${t("meth.s.regles")}</button><button type="button" data-aller="meth-formules">${t("meth.s.formules")}</button>
      <button type="button" data-aller="meth-limites">${t("meth.s.limites")}</button></div>
    <div class="filtres" role="group" aria-label="${t("meth.filtrer")}"><span class="aide">${t("meth.filtrer")}</span>
      ${["tous", ...types].map((k) => `<button type="button" class="puce-filtre ${k}" data-filtre="${k}" aria-pressed="${etat.filtreMeth === k}">${k === "tous" ? t("meth.tous") : t("meth.type." + k)}</button>`).join("")}</div>
    <p class="aide legende-types">${types.map((k) => `<span class="badge ${k}">${t("meth.type." + k)}</span> ${t("meth.def." + k)}`).join("<br>")}</p>
    <h2 id="meth-regles" class="titre-section">${t("meth.s.regles")}</h2>
    ${sections.map((sec) => `<div class="tableau" style="margin-bottom:16px"><table class="donnees meth"><caption>${sec.section[LANGUE]}</caption>
      <thead><tr><th scope="col">${t("meth.col.regle")}</th><th scope="col" style="text-align:left">${t("meth.col.source")}</th><th scope="col">${t("meth.col.verif")}</th><th scope="col" style="text-align:left">${t("meth.col.simpl")}</th></tr></thead>
      <tbody>${sec.regles.map((r) => `<tr><td><span class="badge ${r.type}">${t("meth.type." + r.type)}</span><br>${r[LANGUE]}</td>
        <td class="texte">${r.url ? `<a href="${r.url}">${r.source}</a>` : r.source}</td><td>${r.verif}</td><td class="texte">${r.simpl[LANGUE]}</td></tr>`).join("")}</tbody></table></div>`).join("") || `<p class="vide">${t("meth.aucune")}</p>`}
    <h2 id="meth-formules" class="titre-section">${t("meth.s.formules")}</h2>
    <div class="formules">${formules.map((f) => `<div class="formule"><div class="tete"><h3>${f.titre[LANGUE]}</h3><span class="badge ${f.type}">${t("meth.type." + f.type)}</span></div>
      <pre>${echapper(f.formule)}</pre><p class="aide">${f.note[LANGUE]}</p></div>`).join("") || `<p class="vide">${t("meth.aucune")}</p>`}</div>
    <h2 id="meth-limites" class="titre-section">${t("meth.s.limites")}</h2>
    <ul class="limites">${LIMITES[LANGUE].map((x) => `<li>${x}</li>`).join("")}</ul>
    <button type="button" class="btn secondaire" id="meth-yadan">${t("info.yadan")}</button>`;
  v.querySelectorAll("[data-filtre]").forEach((b) => b.addEventListener("click", () => { etat.filtreMeth = b.dataset.filtre; rendreMethodologie(); }));
  v.querySelectorAll("[data-aller]").forEach((b) => b.addEventListener("click", () => $(b.dataset.aller).scrollIntoView({ behavior: "smooth", block: "start" })));
  $("meth-yadan").addEventListener("click", ouvrirYadan);
}

/* ---------- Exemple des 3 BTC ---------- */
async function ouvrirYadan() {
  if (!etat.pret) return;
  const ex = await appeler("exemple_yadan", {});
  const bloc = (cle, d) => `<div class="tableau"><table class="donnees"><caption>${t("yadan." + cle)}<br><span class="aide" style="font-weight:400">${t("yadan." + cle + ".note")}</span></caption>
    <thead><tr><th scope="col">${t("j.date")}</th><th scope="col">${t("j.compte")}</th><th scope="col" style="text-align:left">${t("j.libelle")}</th><th scope="col">${t("j.debit")}</th><th scope="col">${t("j.credit")}</th></tr></thead>
    <tbody>${d.journal.map((e) => `<tr><td>${e.date}</td><td>${e.compte}</td><td style="text-align:left;font-family:var(--sans);white-space:normal">${echapper(e.libelle)}</td><td>${e.debit ? euros(e.debit) : ""}</td><td>${e.credit ? euros(e.credit) : ""}</td></tr>`).join("")}</tbody></table>
    <p style="padding:10px 18px;margin:0">${t("yadan.ecart", { c: d.cloture.ecart >= 0 ? "4752" : "4742" })} : <b>${euros(Math.abs(d.cloture.ecart))}</b> · ${t("yadan.effet")} : <b>${euros(d.effet_resultat)}</b></p></div>`;
  $("dialogue-contenu").innerHTML = `<div class="graphe-entete"><h1 id="dialogue-titre" style="margin:0">${t("yadan.titre")}</h1><button type="button" class="btn secondaire petit" id="fermer-dialogue">${t("commun.fermer")}</button></div>
    <p class="intro" style="margin:0">${t("yadan.intro")}</p><div class="grille g2">${bloc("texte", ex.texte)}${bloc("article", ex.article)}</div>`;
  $("fermer-dialogue").addEventListener("click", () => $("dialogue").close());
  $("dialogue").showModal();
}

/* ---------- Réglages et sauvegardes ---------- */
function simulations() { return stock.lire(CLES.simulations, []); }
function enregistrerSimulation() {
  if (!etat.resultats) return;
  const liste = simulations();
  const nom = prompt(t("reg.nom"), `${t("app.court")} ${new Date().toLocaleString(locale())}`);
  if (!nom) return;
  const r = etat.resultats, s = r.synthese;
  liste.unshift({ id: Date.now(), nom: nom.slice(0, 80), date: new Date().toISOString(), params: etat.parametresResultats,
    kpis: kpis(r), minimum: s.minimum_amf, impot_A: r.comparaison.A.impot_cumule_median, impot_B: r.comparaison.B.impot_cumule_median,
    exercices: s.exercices, n: s.n_trajectoires });
  stock.ecrire(CLES.simulations, liste.slice(0, 50));
  afficherEtat(t("reg.enregistree", { n: nom }));
  setTimeout(() => afficherEtat(""), 3000);
}
function telecharger(nom, texte) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([texte], { type: "application/json" }));
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function rendreReglages() {
  const v = $("vue-reglages");
  const liste = simulations();
  v.innerHTML = `<h1>${t("reg.titre")}</h1>
    <div class="grille g2" style="margin-bottom:20px"><div class="carte"><h2>${t("langue.label")} · ${t("mode.label")}</h2>
      <div class="actions"><div class="bascule" role="group" aria-label="${t("langue.label")}"><button type="button" data-l="fr">Français</button><button type="button" data-l="en">English</button></div>
      <div class="bascule" role="group" aria-label="${t("mode.label")}"><button type="button" data-m="simplifie">${t("mode.simplifie")}</button><button type="button" data-m="expert">${t("mode.expert")}</button></div></div></div>
    <div class="carte"><h2>${t("reg.exporter")}</h2><div class="actions"><button type="button" class="btn secondaire petit" id="exp-params">${t("reg.exporter")}</button>
      <label class="btn secondaire petit" style="cursor:pointer">${t("reg.importer")}<input type="file" accept="application/json,.json" id="imp-params" class="sr-only"></label></div>
      <p class="aide" style="margin:10px 0 0">${t("reg.local")}</p></div></div>
    <h2>${t("reg.sauvegardes")}</h2>
    <div class="liste-sim" id="liste-sim">${liste.length ? "" : `<p class="aide">${t("reg.aucune")}</p>`}</div>
    <div class="actions" style="margin:12px 0"><button type="button" class="btn petit" id="comparer" ${liste.length < 2 ? "disabled" : ""}>${t("reg.comparer")}</button></div>
    <div id="comparaison"></div>`;
  v.querySelectorAll("[data-l]").forEach((b) => { b.setAttribute("aria-pressed", b.dataset.l === LANGUE); b.addEventListener("click", () => { LANGUE = b.dataset.l; stock.ecrire(CLES.prefs, { mode: etat.mode, langue: LANGUE }); rendre(); }); });
  v.querySelectorAll("[data-m]").forEach((b) => { b.setAttribute("aria-pressed", b.dataset.m === etat.mode); b.addEventListener("click", () => { etat.mode = b.dataset.m; stock.ecrire(CLES.prefs, { mode: etat.mode, langue: LANGUE }); rendre(); }); });
  $("exp-params").addEventListener("click", () => telecharger("parametres-tresorerie-bitcoin.json", JSON.stringify({ format: "tresorerie-bitcoin-2027", version: 2, params: etat.params }, null, 2)));
  $("imp-params").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      const p = d.params || d;
      if (typeof p !== "object" || !Array.isArray(p.lots)) throw new Error();
      const propres = {};
      for (const k of Object.keys(DEFAUTS)) if (k in p) propres[k] = k === "lots" ? p.lots.map(([q, c]) => [Number(q), Number(c)]) : p[k];
      etat.params = { ...DEFAUTS, ...propres }; enregistrerBrouillon(); majExigence();
      afficherEtat(t("reg.import_ok"));
    } catch (_) { afficherEtat(t("reg.import_ko"), true); }
  });
  const box = $("liste-sim");
  liste.forEach((sim) => {
    const d = document.createElement("div");
    d.className = "sim";
    d.innerHTML = `<input type="checkbox" aria-label="${echapper(sim.nom)}" data-id="${sim.id}"><span class="nom">${echapper(sim.nom)}</span>
      <span class="date">${new Date(sim.date).toLocaleString(locale())}</span>
      <button type="button" class="btn secondaire petit" data-a="charger">${t("reg.charger")}</button>
      <button type="button" class="btn secondaire petit" data-a="renommer">${t("reg.renommer")}</button>
      <button type="button" class="btn secondaire petit" data-a="exporter">${t("reg.exporter")}</button>
      <button type="button" class="btn secondaire petit" data-a="supprimer">${t("reg.supprimer")}</button>`;
    d.querySelector('[data-a="charger"]').addEventListener("click", () => { etat.params = { ...DEFAUTS, ...sim.params }; enregistrerBrouillon(); majExigence(); aller("simulation"); });
    d.querySelector('[data-a="renommer"]').addEventListener("click", () => {
      const n = prompt(t("reg.nom"), sim.nom); if (!n) return;
      const l = simulations(); const x = l.find((y) => y.id === sim.id); if (x) x.nom = n.slice(0, 80); stock.ecrire(CLES.simulations, l); rendreReglages();
    });
    d.querySelector('[data-a="exporter"]').addEventListener("click", () => telecharger(`simulation-${sim.id}.json`, JSON.stringify({ format: "tresorerie-bitcoin-2027", version: 2, nom: sim.nom, params: sim.params }, null, 2)));
    d.querySelector('[data-a="supprimer"]').addEventListener("click", () => {
      if (!confirm(t("reg.confirmer_suppr", { n: sim.nom }))) return;
      stock.ecrire(CLES.simulations, simulations().filter((y) => y.id !== sim.id)); rendreReglages();
    });
    box.appendChild(d);
  });
  $("comparer").addEventListener("click", () => {
    const ids = [...box.querySelectorAll("input:checked")].map((i) => Number(i.dataset.id));
    const choix = simulations().filter((s) => ids.includes(s.id)).slice(0, 4);
    if (choix.length < 2) { $("comparaison").innerHTML = `<p class="aide">${t("reg.selection")}</p>`; return; }
    const lignes = [
      [t("res.kpi.marge"), (s) => compact(s.kpis.marge)], [t("res.kpi.seuil"), (s) => pct(s.kpis.seuil)], [t("res.kpi.vente"), (s) => pct(s.kpis.vente)],
      [t("res.kpi.drawdown"), (s) => pct(s.kpis.dd, 0)], [t("info.minimum"), (s) => euros(s.minimum)], ["IS A", (s) => compact(s.impot_A)], ["IS B", (s) => compact(s.impot_B)],
      [t("p.lecture_fiscale"), (s) => s.params.lecture_fiscale], [t("p.modele"), (s) => t("p.modele." + s.params.modele)],
      [t("p.capitaux_propres"), (s) => euros(s.params.capitaux_propres)], [t("p.tresorerie_eur"), (s) => euros(s.params.tresorerie_eur)],
      [t("p.lots"), (s) => nombre(s.params.lots.reduce((a, [q]) => a + q, 0), 3) + " BTC"], [t("p.cours_depart"), (s) => euros(s.params.cours_depart)],
    ];
    $("comparaison").innerHTML = `<div class="tableau"><table class="donnees"><caption>${t("reg.comparaison")}</caption><thead><tr><th scope="col"></th>${choix.map((s) => `<th scope="col">${echapper(s.nom)}</th>`).join("")}</tr></thead>
      <tbody>${lignes.map(([nom, f]) => `<tr><td>${nom}</td>${choix.map((s) => `<td>${f(s)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  });
}

/* ---------- Rapport PDF (impression du navigateur) ---------- */
function exporterRapport() {
  const r = etat.resultats;
  if (!r) return;
  $("rapport").className = "";
  const s = r.synthese, P = etat.parametresResultats, E = s.exercices.length, ex = s.exigence;
  const tab = (lignes, entetes) => `<table>${entetes ? `<thead><tr>${entetes.map((e) => `<th>${e}</th>`).join("")}</tr></thead>` : ""}<tbody>${lignes.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const params = (ids) => tab(ids.map((id) => [echapper(libelle(PAR_ID[id])), echapper((() => { const sauve = etat.params; etat.params = P; const v = valeurAffichee(PAR_ID[id]); etat.params = sauve; return v; })())]));
  const d = (() => { const sauve = etat.params; etat.params = P; const x = derives(); etat.params = sauve; return x; })();
  const graphe = (id) => { const g = $(id); return g && g.querySelector("svg") ? `<div class="graphe-rapport">${g.querySelector("svg").outerHTML}</div>` : ""; };
  const sources = METHODOLOGIE.flatMap((sec) => sec.regles).filter((x) => x.url).map((x) => [x.source, x.url]);
  const uniques = [...new Map(sources.map(([a, b]) => [b, a])).entries()];
  const limites = METHODOLOGIE.flatMap((sec) => sec.regles).filter((x) => x.type === "simplification" || x.type === "fiscal").map((x) => `<li>${x[LANGUE]} ${x.simpl[LANGUE] !== "—" ? "— " + x.simpl[LANGUE] : ""}</li>`).join("");
  const C = r.comparaison;
  $("rapport").innerHTML = `<h1>${t("rap.titre")}</h1><p>${t("rap.genere", { d: new Date().toLocaleString(locale()) })}</p>
    ${resumeTexte(r).map((x) => `<p>${x}</p>`).join("")}
    <h2>1. ${t("rap.s1")}</h2>${params(["statut", "capitaux_propres", "frais_generaux", "encours_geres", "resultat_hors_btc", "deductions_prudentielles", "tresorerie_eur"])}
    ${tab([[t("info.valeur"), euros(d.vv)], [t("info.cout"), euros(d.cout)], [t("info.latent"), euros(d.ecart)], [t("info.part"), pct(d.part)]])}
    <h2>2. ${t("rap.s2")}</h2>${params(["cours_depart", "n_exercices", "n_trajectoires", "modele", P.modele === "historique" ? "tendance_historique" : "volatilite", "graine", "tresorerie_minimum", "vente_volontaire"])}
    <h2>3. ${t("rap.s3")}</h2>${params(["methode", "frais_cession"])}<p>${t("info.comptes")}</p>
    <h2>4. ${t("rap.s4")}</h2>${params(["lecture_fiscale", "taux_is", "taux_reduit_pme", "contribution_sociale", "provision_deductible", "deficit_reporte"])}
    ${tab(Object.keys(C[P.lecture_fiscale].fiscal_median).map((k) => [t("res.l." + k), ...C[P.lecture_fiscale].fiscal_median[k].map(euros)]), ["", ...s.exercices])}
    <h2>5. ${t("rap.s5")}</h2>${tab([[t("p.statut"), echapper(ex.libelle)], ["125 000 € + 0,02 %", euros(ex.complement_encours)], ["¼ " + t("p.frais_generaux").toLowerCase(), euros(ex.quart_frais_generaux)], [t("info.minimum"), euros(ex.minimum)], [t("info.seuil"), euros(ex.seuil_placement)]])}
    <h2>6. ${t("rap.s6")}</h2>
    ${tab([[t("res.kpi.marge"), compact(kpis(r).marge)], [t("res.l.marge_p5"), compact(s.marge_min_quantiles[0])], [t("res.kpi.seuil"), pct(s.proba_sous_minimum)], [t("res.kpi.vente"), pct(s.proba_vente_forcee)], [t("res.kpi.drawdown"), pct(s.drawdown_tresorerie_quantiles[1], 0)], [t("res.l.is_cumule") + " (A)", compact(C.A.impot_cumule_median)], [t("res.l.is_cumule") + " (B)", compact(C.B.impot_cumule_median)]])}
    ${graphe("g-cours")}${graphe("g-capital")}
    <h2>7. ${t("rap.s7")}</h2>${etat.stress ? tableStress(etat.stress).replace('class="donnees"', "") : `<p>${t("rap.non_calcule")}</p>`}
    <h2>8. ${t("rap.s8")}</h2><table><tbody>${lignesLiquidite(s).map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</tbody></table>
    <h2>9. ${t("rap.s9")}</h2>${tab(["proba_sous_minimum", "marge_min_p5", "proba_vente_forcee_B", "prime_nette_par_an", "hausse_abandonnee_mediane"].map((k) => [t("couv.l." + k), ...["aucune", "puts", "collar", "calls"].map((c) => k.startsWith("proba") ? pct(r.protections[c][k]) : compact(r.protections[c][k]))]), ["", ...["aucune", "puts", "collar", "calls"].map((c) => t("p.strategie." + c))])}
    <p>${t("couv.avert")}</p>
    <h2>10. ${t("rap.s10")}</h2><ul>${limites}</ul>
    <h2>11. ${t("rap.s11")}</h2><ul>${uniques.map(([url, nom]) => `<li>${nom} : ${url}</li>`).join("")}</ul>`;
  window.print();
}


/* ---------- Lecture des résultats : explications et bilan d'ouverture ---------- */
function explications(r) {
  const s = r.synthese, P = etat.parametresResultats, init = r.situation_initiale, E = s.exercices.length, out = [];
  if (s.drawdown_tresorerie_quantiles[1] >= 0.3 && s.proba_vente_forcee < 0.05) out.push(t("lire.baisse_sans_vente", { d: pct(s.drawdown_tresorerie_quantiles[1], 0) }));
  if (s.proba_sous_minimum > 0 && s.marge_quantiles["50"][E - 1] > 0) out.push(t("lire.mediane_et_franchissement", { p: pct(s.proba_sous_minimum) }));
  out.push(t("lire.asymetrie"));
  if (init.provision > 0) out.push(t(init.provision_ouverture_constatee ? "lire.ouverture_constatee" : "lire.ouverture_a_constater", { p: compact(init.provision) }));
  const strat = P.appliquer_resultats ? P.strategie : "aucune";
  if ((strat === "collar" || strat === "calls") && (P.reglement || "especes") === "especes") out.push(t("lire.calls_especes"));
  out.push(t("lire.minimum", { b: compact(s.exigence.complement_encours), q: compact(s.exigence.quart_frais_generaux), m: compact(s.minimum_amf) }));
  return out;
}
function tableOuverture(i) {
  const l = [["stress.l.cours_final", euros(i.cours)], ["ouv.quantite", nombre(i.quantite, 4)], ["info.cout", euros(i.cout)], ["info.valeur", euros(i.valeur_btc)],
    ["ouv.tresorerie", euros(i.tresorerie_eur)], ["stress.l.valeur_portefeuille", euros(i.valeur_portefeuille)], ["info.part", pct(i.allocation_btc)],
    ["ouv.4752", euros(i.compte_4752)], ["ouv.4742", euros(i.compte_4742)], ["ouv.provision", euros(i.provision) + (i.provision > 0 ? (i.provision_ouverture_constatee ? " · " + t("info.deja_constatee") : " · " + t("info.a_constater")) : "")],
    ["p.capitaux_propres", euros(i.capitaux_propres)], ["stress.l.fonds_propres_reglementaires", euros(i.fonds_propres_reglementaires)],
    ["info.minimum", euros(i.minimum_amf)], ["info.marge_initiale", euros(i.marge_reglementaire)]];
  return `<table class="donnees"><caption>${t("ouv.titre")}<br><span class="aide" style="font-weight:400">${t("ouv.note")}</span></caption><tbody>${l.map(([k, v]) => `<tr><td>${t(k)}</td><td>${v}</td></tr>`).join("")}</tbody></table>`;
}

/* ---------- Stress inversé ---------- */
function rendreInverse() {
  const box = $("c-inverse");
  if (!box) return;
  const inv = etat.inverse;
  if (!inv) { box.innerHTML = `<h2>${t("inv.titre")}</h2><p class="aide" style="margin:0">${t("res.vide")}</p>`; return; }
  const cell = (x, sens) => x ? `<b>${sens === "baisse" ? "" : "+"}${pct(x.choc, 1)}</b><br><span class="aide">${t("inv.cours")} ${euros(x.cours)}</span>` : `<span class="aide">${t(sens === "baisse" ? "inv.jamais_baisse" : "inv.jamais_hausse")}</span>`;
  box.innerHTML = `<h2>${t("inv.titre")}</h2><p class="aide">${t("inv.intro")}</p>
    <div class="tableau" style="box-shadow:none;border:0"><table class="donnees"><thead><tr><th scope="col">${t("inv.seuil")}</th><th scope="col">${t("inv.baisse")}</th><th scope="col">${t("inv.hausse")}</th></tr></thead>
    <tbody>${["minimum", "seuil_130", "vente_forcee", "defaut"].map((k) => `<tr><td>${t("inv." + k)}</td><td>${cell(inv.seuils[k].baisse, "baisse")}</td><td>${cell(inv.seuils[k].hausse, "hausse")}</td></tr>`).join("")}</tbody></table></div>
    <p class="aide hypothese" style="margin:12px 0 0">${t("inv.methode", { p: pct(inv.methode.precision, 1) })}</p>`;
}

/* ---------- Journal comptable par exercice ---------- */
function rendreJournal() {
  const box = $("c-journal");
  if (!box) return;
  const j = etat.journal;
  box.innerHTML = `<div class="graphe-entete"><h2 style="margin:0">${t("jr.titre")}</h2></div><p class="aide">${t("jr.intro")}</p>
    <div class="actions" style="margin-bottom:12px"><label class="champ" style="max-width:220px"><span>${t("jr.choc")}</span><input type="number" id="choc-journal" step="5" min="-95"></label>
    <button type="button" class="btn secondaire" id="journal-lancer" style="align-self:flex-end">${t("jr.lancer")}</button></div><div id="journal-contenu"></div>`;
  const ip = $("choc-journal");
  ip.value = etat.params.choc_journal;
  ip.addEventListener("input", () => { etat.params.choc_journal = ip.value === "" ? "" : Number(ip.value); enregistrerBrouillon(); });
  const b = $("journal-lancer");
  b.disabled = !etat.pret || etat.calcul;
  b.addEventListener("click", async () => {
    let p; try { p = parametresMoteur(); } catch (e) { afficherEtat(e.message, true); return; }
    b.disabled = true;
    try { etat.journal = await appeler("journal", p); rendreJournal(); } catch (e) { afficherEtat(t("etat.erreur") + e.message, true); } finally { b.disabled = false; }
  });
  if (!j) return;
  const ok = (v) => v ? `<span class="ok">✓</span>` : `<span class="negatif">✗</span>`;
  $("journal-contenu").innerHTML = j.exercices.map((ex) => {
    const c = ex.controles;
    return `<details class="repli" ${ex === j.exercices[0] ? "open" : ""}><summary>${t("jr.exercice", { a: ex.annee })} · ${c.equilibre && c.solde_522_ok && c.resultat_ok ? t("jr.controles_ok") : t("jr.controles_ko")}</summary>
      <div class="tableau"><table class="donnees"><thead><tr><th scope="col">${t("j.compte")}</th><th scope="col" style="text-align:left">${t("j.libelle")}</th><th scope="col">${t("j.debit")}</th><th scope="col">${t("j.credit")}</th></tr></thead>
      <tbody>${ex.ecritures.map((e) => `<tr><td>${e.compte}</td><td style="text-align:left;font-family:var(--sans);white-space:normal">${echapper(e.libelle)}</td><td>${e.debit ? euros(e.debit) : ""}</td><td>${e.credit ? euros(e.credit) : ""}</td></tr>`).join("")}
      <tr class="fort"><td></td><td style="text-align:left;font-family:var(--sans)">${t("jr.total")}</td><td>${euros(c.total_debit)}</td><td>${euros(c.total_credit)}</td></tr></tbody></table>
      <table class="donnees"><caption>${t("jr.controles")}</caption><tbody>
        <tr><td>${t("jr.c.equilibre")}</td><td>${ok(c.equilibre)}</td></tr>
        <tr><td>${t("jr.c.522", { v: euros(c.solde_522), w: euros(c.valeur_venale) })}</td><td>${ok(c.solde_522_ok)}</td></tr>
        <tr><td>${t("jr.c.resultat", { j: euros(c.resultat_bitcoin_journal), m: euros(c.resultat_bitcoin_moteur) })}</td><td>${ok(c.resultat_ok)}</td></tr>
        <tr><td>${t("ouv.4752")} / ${t("ouv.4742")} / ${t("ouv.provision")}</td><td>${euros(c.compte_4752)} / ${euros(c.compte_4742)} / ${euros(c.provision)}</td></tr>
      </tbody></table></div></details>`;
  }).join("") + `<p class="aide" style="margin:10px 0 0">${t("jr.note")}</p>`;
}

/* ---------- Couverture : décomposition et optimisation ---------- */
function rendreDecomposition(P, cols) {
  const lignes = ["variation_cours", "prime_nette_payee", "frais_options", "reglements_euros", "btc_livres", "produit_livraisons", "resultat_options_compta",
    "ventes_forcees_options", "gain_latent_non_comptabilise", "provision", "marge_min"];
  const f = (k, v) => k === "variation_cours" ? (v > 0 ? "+" : "") + pct(v, 0) : k === "btc_livres" ? nombre(v, 2) : compact(v);
  const n = P.aucune.decomposition.n_pires;
  $("t-decomposition").innerHTML = `<table class="donnees"><caption>${t("dec.titre", { n: nombre(n) })}<br><span class="aide" style="font-weight:400">${t("dec.intro")}</span></caption>
    <thead><tr><th scope="col"></th>${cols.map((c) => `<th scope="col">${t("p.strategie." + c)}</th>`).join("")}</tr></thead>
    <tbody>${lignes.map((k) => `<tr class="${k === "marge_min" ? "fort" : ""}"><td>${t("dec." + k)}</td>${cols.map((c) => { const v = P[c].decomposition.pires[k]; return `<td class="${k === "marge_min" && v < 0 ? "negatif" : ""}">${f(k, v)}</td>`; }).join("")}</tr>`).join("")}</tbody></table>
    <p class="aide" style="padding:0 18px 14px;margin:0">${t("dec.lecture")}</p>`;
}
const zero = (x) => (Math.abs(x) < 0.5 ? 0 : x);
function rendreOptimisation() {
  const box = $("c-optimisation");
  if (!box) return;
  const p = etat.params, o = etat.optimisation;
  const estMarge = p.opt_contrainte === "marge_min_p5";
  box.innerHTML = `<h2>${t("opt.titre")}</h2><p class="aide">${t("opt.intro")}</p>
    <div class="actions" style="align-items:flex-end;margin-bottom:12px">
      <label class="champ" style="max-width:260px"><span>${t("opt.contrainte")}</span><select id="opt-contrainte">${["proba_sous_minimum", "proba_vente_forcee", "marge_min_p5"].map((c) => `<option value="${c}">${t("opt.c." + c)}</option>`).join("")}</select></label>
      <label class="champ" style="max-width:170px"><span>${estMarge ? t("opt.limite_eur") : t("opt.limite_pct")}</span><input type="number" id="opt-limite" step="${estMarge ? 50000 : 1}"></label>
      <label class="champ" style="max-width:240px"><span>${t("opt.cout")}</span><select id="opt-cout"><option value="economique">${t("opt.cout.economique")}</option><option value="decaisse">${t("opt.cout.decaisse")}</option></select></label>
      <button type="button" class="btn secondaire" id="opt-lancer">${t("opt.lancer")}</button></div><div id="opt-contenu"></div>
    <p class="aide hypothese" style="margin:12px 0 0">${t("opt.avert")}</p>`;
  const sc = $("opt-contrainte"), il = $("opt-limite"), co = $("opt-cout");
  sc.value = p.opt_contrainte; il.value = p.opt_limite; co.value = p.opt_cout;
  sc.addEventListener("change", () => { p.opt_contrainte = sc.value; p.opt_limite = sc.value === "marge_min_p5" ? 0 : 5; enregistrerBrouillon(); rendreOptimisation(); });
  il.addEventListener("input", () => { p.opt_limite = il.value === "" ? "" : Number(il.value); enregistrerBrouillon(); });
  co.addEventListener("change", () => { p.opt_cout = co.value; enregistrerBrouillon(); });
  const b = $("opt-lancer");
  b.disabled = !etat.pret || etat.calcul;
  b.addEventListener("click", async () => {
    let q; try { q = parametresMoteur(); } catch (e) { afficherEtat(e.message, true); return; }
    b.disabled = true;
    try { afficherEtat(`${t("etat.calcul")} : ${t("opt.titre")}`, false, 0.5); etat.optimisation = await appeler("optimiser", q); afficherEtat(""); rendreOptimisation(); }
    catch (e) { afficherEtat(t("etat.erreur") + e.message, true); } finally { b.disabled = false; }
  });
  if (!o) return;
  const ligne = (l) => `<tr><td style="text-align:left;font-family:var(--sans)">${t("p.strategie." + l.strategie)}</td><td>${pct(l.part, 0)}</td><td>${l.strategie === "aucune" ? "—" : pct(l.k_put, 0)}</td><td>${l.k_call ? pct(l.k_call, 0) : "—"}</td>
    <td>${euros(zero(l.cout_economique))}</td><td>${euros(zero(l.cout_annuel))}</td><td>${compact(l.hausse_abandonnee)}</td><td>${pct(l.proba_sous_minimum)}</td><td>${pct(l.proba_vente_forcee)}</td><td>${compact(l.marge_min_p5)}</td></tr>`;
  const entete = `<thead><tr><th scope="col" style="text-align:left">${t("p.strategie")}</th><th scope="col">${t("opt.h.part")}</th><th scope="col">Put</th><th scope="col">Call</th><th scope="col">${t("opt.h.cout_eco")}</th><th scope="col">${t("opt.h.cout_dec")}</th><th scope="col">${t("opt.h.hausse")}</th><th scope="col">${t("opt.h.min")}</th><th scope="col">${t("opt.h.vente")}</th><th scope="col">${t("opt.h.marge")}</th></tr></thead>`;
  const m = o.meilleure;
  $("opt-contenu").innerHTML = `<p>${m && m.strategie === "aucune" ? t("opt.sans_besoin", { n: o.n_candidats }) : m ? t("opt.meilleure", { s: t("p.strategie." + m.strategie), p: pct(m.part, 0), n: o.n_candidats, tr: nombre(o.n_trajectoires) }) : t("opt.aucune", { n: o.n_candidats })}</p>
    <div class="tableau" style="box-shadow:none"><table class="donnees"><caption>${t("opt.admissibles")}</caption>${entete}<tbody>${ligne(o.sans_couverture)}${o.admissibles.filter((l) => l.strategie !== "aucune").map(ligne).join("")}</tbody></table></div>
    <details class="repli"><summary>${t("opt.frontiere")}</summary><div class="tableau" style="box-shadow:none"><table class="donnees">${entete}<tbody>${o.frontiere.map(ligne).join("")}</tbody></table></div>
    <p class="aide" style="margin:8px 0 0">${t("opt.frontiere_note")}</p></details>`;
}

/* ---------- Politiques de trésorerie ---------- */
function rendrePolitiques() {
  const v = $("vue-politiques");
  const pol = etat.politiques;
  v.innerHTML = `<p class="intro">${t("pol.intro")}</p><div class="actions" style="margin-bottom:16px">
    <button type="button" class="btn accent" id="pol-lancer">${t("pol.lancer")}</button></div><div id="pol-contenu"></div>`;
  const b = $("pol-lancer");
  b.disabled = !etat.pret || etat.calcul;
  b.addEventListener("click", async () => {
    let p; try { p = parametresMoteur(); } catch (e) { afficherEtat(e.message, true); return; }
    b.disabled = true;
    try { afficherEtat(`${t("etat.calcul")} : ${t("etape.politiques")}`, false, 0.5); etat.politiques = await appeler("politiques", p); afficherEtat(""); rendreAnalyse(); }
    catch (e) { afficherEtat(t("etat.erreur") + e.message, true); } finally { b.disabled = false; }
  });
  if (!pol) { $("pol-contenu").innerHTML = `<div class="carte"><p style="margin:0">${t("res.vide")}</p></div>`; return; }
  const toutes = [["allocation", (x) => pct(x, 0)], ["rendement_median", (x) => pct(x)], ["rendement_p5", (x) => pct(x)], ["perte_p5", compact], ["drawdown_p95", (x) => pct(x, 0)],
    ["proba_sous_minimum", (x) => pct(x)], ["marge_min_p5", compact], ["proba_sous_seuil_liquide", (x) => pct(x)], ["proba_vente_forcee", (x) => pct(x)], ["vente_forcee_mediane_si", compact], ["proba_defaut", (x) => pct(x)]];
  const essentielles = ["allocation", "rendement_median", "perte_p5", "drawdown_p95", "proba_sous_minimum", "proba_vente_forcee"];
  const cols = etat.mode === "expert" ? toutes : toutes.filter(([k]) => essentielles.includes(k));
  const neg = (k, x) => (k === "perte_p5" || k === "marge_min_p5" || k.startsWith("rendement")) && x < 0 ? "negatif" : "";
  const tri = [...pol.politiques].sort((a, b) => a.allocation - b.allocation);
  const actuelle = tri.find((l) => l.nom === "actuelle");
  $("pol-contenu").innerHTML = `<div class="carte graphe" style="margin-bottom:16px"><div class="graphe-entete"><h2 style="margin:0">${t("ana.g.pol")}</h2><span>${t("ana.g.pol.leg")}</span></div><div id="g-politiques"></div></div>
    <div class="tableau"><table class="donnees"><caption>${t("pol.tableau", { t: euros(pol.tresorerie_totale), n: nombre(pol.n_trajectoires), e: pol.n_exercices })}</caption>
    <thead><tr><th scope="col" style="text-align:left">${t("pol.politique")}</th>${cols.map(([k]) => `<th scope="col">${t("pol.h." + k)}</th>`).join("")}</tr></thead>
    <tbody>${pol.politiques.map((l) => `<tr class="${l.nom === "actuelle" ? "fort" : ""}"><td style="text-align:left;font-family:var(--sans)">${l.nom === "actuelle" ? t("pol.actuelle") : l.nom}</td>${cols.map(([k, f]) => `<td class="${neg(k, l[k])}">${f(l[k])}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <p class="aide" style="padding:0 18px 14px;margin:0">${t("pol.note")}</p></div>`;
  const xs = tri.map((l) => pct(l.allocation, 0) + (l.nom === "actuelle" ? " ●" : ""));
  grapheLignes($("g-politiques"), { x: xs, nomX: t("pol.h.allocation"), libelle: t("ana.g.pol"),
    series: [
      { nom: t("pol.h.rendement_median"), valeurs: tri.map((l) => l.rendement_median), format: (v) => pct(v, 0), couleur: COULEURS.turquoise },
      { nom: t("pol.h.proba_sous_minimum"), valeurs: tri.map((l) => l.proba_sous_minimum), format: (v) => pct(v, 0), couleur: COULEURS.rouge },
      { nom: t("pol.h.proba_vente_forcee"), valeurs: tri.map((l) => l.proba_vente_forcee), format: (v) => pct(v, 0), couleur: COULEURS.orange,
        repereX: actuelle ? xs[tri.indexOf(actuelle)] : null, repereTexte: t("pol.actuelle") },
    ] });
}

/* ---------- Rapport exécutif d'une page ---------- */
function exporterRapportCourt() {
  const r = etat.resultats;
  if (!r) return;
  const s = r.synthese, P = etat.parametresResultats, E = s.exercices.length, k = kpis(r), ex = s.exigence, init = r.situation_initiale;
  const strat = P.appliquer_resultats ? t("p.strategie." + P.strategie) : t("p.strategie.aucune");
  const kpi = (titre, val) => `<div class="kpi-court"><span>${titre}</span><b>${val}</b></div>`;
  const inv = etat.inverse ? etat.inverse.seuils : null;
  const seuil = (x) => x ? (x.choc > 0 ? "+" : "") + pct(x.choc, 0) + " (" + compact(x.cours) + ")" : "—";
  const st = etat.stress ? etat.stress.scenarios : null;
  const ligneStress = (n) => st && st[n] ? `<tr><td>${t("stress." + n)}</td><td>${(st[n].choc > 0 ? "+" : "") + pct(st[n].choc, 0)}</td><td>${compact(st[n].provision)}</td><td>${compact(st[n].fonds_propres_reglementaires)}</td><td>${compact(st[n].marge_reglementaire)}</td></tr>` : "";
  const graphe = $("g-capital") && $("g-capital").querySelector("svg") ? `<div class="graphe-rapport">${$("g-capital").querySelector("svg").outerHTML}</div>` : "";
  $("rapport").className = "court";
  $("rapport").innerHTML = `<h1>${t("rapc.titre")}</h1>
    <p class="meta">${t("rap.genere", { d: new Date().toLocaleString(locale()) })} · ${nombre(s.n_trajectoires)} ${t("rapc.trajectoires")} · ${s.exercices[0]}–${s.exercices[E - 1]} · ${t("p.lecture_fiscale." + P.lecture_fiscale)} · ${t("p.strategie")} : ${strat}</p>
    <div class="kpis-court">${kpi(t("res.kpi.marge"), compact(k.marge))}${kpi(t("res.kpi.seuil"), pct(k.seuil))}${kpi(t("res.kpi.vente"), pct(k.vente))}${kpi(t("res.kpi.drawdown"), pct(k.dd, 0))}</div>
    <h2>${t("res.synthese")}</h2>${resumeTexte(r).map((x) => `<p>${x}</p>`).join("")}
    <div class="deux">
      <div><h2>${t("rapc.depart")}</h2><table><tbody>
        <tr><td>${t("info.valeur")}</td><td>${compact(init.valeur_btc)}</td></tr><tr><td>${t("ouv.tresorerie")}</td><td>${compact(init.tresorerie_eur)}</td></tr>
        <tr><td>${t("ouv.provision")}</td><td>${compact(init.provision)}</td></tr><tr><td>${t("stress.l.fonds_propres_reglementaires")}</td><td>${compact(init.fonds_propres_reglementaires)}</td></tr>
        <tr><td>${t("info.minimum")} (${ex.article_minimum})</td><td>${compact(ex.minimum)}</td></tr><tr><td>${t("info.min_detail")}</td><td>max(${compact(ex.complement_encours)} ; ${compact(ex.quart_frais_generaux)})</td></tr>
      </tbody></table>
      <h2>${t("inv.titre")}</h2><table><thead><tr><th></th><th>${t("inv.baisse")}</th><th>${t("inv.hausse")}</th></tr></thead><tbody>
        ${inv ? ["minimum", "vente_forcee"].map((c) => `<tr><td>${t("inv." + c)}</td><td>${seuil(inv[c].baisse)}</td><td>${seuil(inv[c].hausse)}</td></tr>`).join("") : ""}</tbody></table></div>
      <div><h2>${t("res.g.capital")}</h2>${graphe}
      <h2>${t("stress.titre")}</h2><table><thead><tr><th></th><th>${t("stress.l.choc")}</th><th>${t("stress.l.provision")}</th><th>${t("rapc.fpr")}</th><th>${t("rapc.marge")}</th></tr></thead><tbody>
        ${["baissier", "severe", "haussier"].map(ligneStress).join("")}</tbody></table></div>
    </div>
    <p class="avert">${t("rapc.avert")}</p>`;
  window.print();
  setTimeout(() => { $("rapport").className = ""; }, 500);
}

/* ---------- Démarrage ---------- */
/* Premier affichage instantané : pour les hypothèses par défaut, les résultats sont précalculés au déploiement
   (même moteur Python, mêmes paramètres, vérifiés champ par champ). Le moteur se charge en parallèle. */
function memesParametres(a, b) {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => memesParametres(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => memesParametres(a[k], b[k]));
  }
  return false;
}
async function chargerPrecalcul() {
  try {
    const rep = await fetch("data/precalcul.json", { cache: "no-cache" });
    if (!rep.ok) return false;
    const pc = await rep.json();
    if (etat.resultats || etat.calcul) return false;
    const brouillon = stock.lire(CLES.brouillon, {}), avant = etat.params;
    const essai = { ...etat.params, lots: etat.params.lots.map((l) => [...l]) };
    if (!brouillon.cours_depart) essai.cours_depart = pc.parametres.cours_depart;
    if (pc.historique && !etat.historique) essai.modele = brouillon.modele || "historique";
    etat.params = essai;
    let egal = false;
    try { egal = memesParametres(parametresMoteur(), pc.parametres); } catch (_) { egal = false; }
    if (!egal) { etat.params = avant; return false; }
    Object.assign(etat, { resultats: pc.lancer, stress: pc.stress, inverse: pc.inverse, sensibilite: pc.sensibilite,
      politiques: pc.politiques, apercu: pc.apercu, exigence: pc.exigence });
    if (pc.historique && !etat.historique) etat.historique = pc.historique;
    etat.parametresResultats = JSON.parse(JSON.stringify(etat.params));
    etat.modifie = false;
    majInfosDonnees();
    rendreVue(etat.vue);
    return true;
  } catch (_) { return false; }
}
afficherEtat(t("etat.chargement"));
demarrerMoteur();
rendre();
suivreAncre();
if (!location.hash || location.hash === "#presentation") afficherVue("tableau");
if (location.hash === "#presentation") ouvrirPresentation();
chargerPrecalcul();

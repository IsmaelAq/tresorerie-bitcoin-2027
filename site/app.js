/* Interface du simulateur : collecte des paramètres, appel du moteur Python (Pyodide), graphiques SVG. */
"use strict";

const MODULES = ["__init__", "amf", "comptes", "fiscal", "options", "scenarios", "simulation", "interface"];
const ANNEE_DEPART = 2026;
const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const euros = (v) => (v == null || isNaN(v) ? "—" : nf.format(Math.round(v)) + " €");
const pct = (v) => (v == null || isNaN(v) ? "—" : (100 * v).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " %");
function compact(v) {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " M€";
  if (a >= 1e3) return (v / 1e3).toLocaleString("fr-FR", { maximumFractionDigits: 0 }) + " k€";
  return nf.format(v) + " €";
}
const num = (id) => parseFloat($(id).value);
const radio = (name) => document.querySelector(`input[name=${name}]:checked`).value;

let py = null, moteur = null, racine = null, resultats = null, lectureAffichee = "A";

/* ---------- état ---------- */
function etat(texte, erreur = false) {
  const e = $("etat");
  e.textContent = texte;
  e.classList.toggle("erreur", erreur);
  e.hidden = !texte;
}

/* ---------- onglets ---------- */
const onglets = [...document.querySelectorAll("[role=tab]")];
function ouvrir(tab) {
  onglets.forEach((t) => {
    const actif = t === tab;
    t.setAttribute("aria-selected", actif);
    t.tabIndex = actif ? 0 : -1;
    $(t.getAttribute("aria-controls")).hidden = !actif;
  });
  tab.focus();
  window.scrollTo({ top: 0 });
}
onglets.forEach((t, i) => {
  t.addEventListener("click", () => ouvrir(t));
  t.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") ouvrir(onglets[(i + 1) % onglets.length]);
    if (e.key === "ArrowLeft") ouvrir(onglets[(i - 1 + onglets.length) % onglets.length]);
  });
});
$("vers-scenarios").addEventListener("click", () => ouvrir($("onglet-scenarios")));

/* ---------- lots ---------- */
function ajouterLot(q = 1, prix = 80000) {
  const tr = document.createElement("tr");
  tr.innerHTML = `<td><input type="number" aria-label="Bitcoins" step="0.01" min="0" value="${q}"></td>
    <td><input type="number" aria-label="Prix unitaire en euros" step="100" min="1" value="${prix}"></td>
    <td><button type="button" class="supprimer" aria-label="Retirer cet achat">✕</button></td>`;
  tr.querySelector("button").addEventListener("click", () => {
    if ($("lots").children.length > 1) tr.remove();
  });
  $("lots").appendChild(tr);
}
ajouterLot(25, 60000);
ajouterLot(15, 110000);
$("ajouter-lot").addEventListener("click", () => ajouterLot());
const lots = () => [...$("lots").children].map((tr) => [...tr.querySelectorAll("input")].map((i) => parseFloat(i.value)))
  .filter(([q, p]) => q > 0 && p > 0);

/* ---------- paramètres ---------- */
function parametres() {
  const l = lots();
  if (!l.length) throw new Error("Saisissez au moins un achat de bitcoin.");
  return {
    annee_depart: ANNEE_DEPART,
    lots: l,
    methode: $("methode").value,
    tresorerie_eur: num("tresorerie_eur"),
    capitaux_propres: num("capitaux_propres"),
    frais_generaux: num("frais_generaux"),
    encours_geres: num("encours_geres"),
    resultat_hors_btc: num("resultat_hors_btc"),
    cours_depart: num("cours_depart"),
    taux_is: num("taux_is") / 100,
    taux_reduit_pme: $("taux_reduit_pme").checked,
    tresorerie_minimum: num("tresorerie_minimum"),
    frais_cession: num("frais_cession") / 100,
    lecture_fiscale: radio("lecture"),
    provision_deductible: $("provision_deductible").checked,
    n_exercices: parseInt($("n_exercices").value, 10),
    scenario: {
      modele: radio("modele"),
      n_trajectoires: Math.min(20000, Math.max(100, parseInt($("n_trajectoires").value, 10))),
      graine: parseInt($("graine").value, 10),
      mois_par_bloc: parseInt($("mois_par_bloc").value, 10),
      derive: num("derive") / 100,
      volatilite: num("volatilite") / 100,
      intensite_sauts: num("intensite_sauts"),
      moyenne_saut: num("moyenne_saut") / 100,
      ecart_saut: num("ecart_saut") / 100,
    },
    couverture: {
      strategie: $("appliquer_resultats").checked ? radio("strategie") : "aucune",
      strategie_affichee: radio("strategie"),
      part: num("part") / 100,
      k_put: num("k_put") / 100,
      k_call: num("k_call") / 100,
      volatilite: num("vol_implicite") / 100,
      taux: num("taux_options") / 100,
      comptabilite_couverture: $("comptabilite_couverture").checked,
    },
  };
}

/* ---------- minimum AMF (moteur Python) ---------- */
function majMinimum() {
  if (!racine) return;
  const m = racine.fonds_propres_minimum(num("frais_generaux") || 0, num("encours_geres") || 0);
  $("minimum-amf").textContent = euros(m);
  $("seuil-amf").textContent = euros(racine.seuil_placement_liquide(m));
  const complement = 125000 + 0.0002 * Math.max(0, (num("encours_geres") || 0) - 250e6);
  $("minimum-detail").textContent = `Le plus élevé de : 125 000 € + 0,02 % des encours au-delà de 250 M€ (${euros(Math.min(complement, 1e7))}) et le quart des frais généraux (${euros((num("frais_generaux") || 0) / 4)}).`;
}
["frais_generaux", "encours_geres"].forEach((id) => $(id).addEventListener("input", majMinimum));

/* ---------- modèle de scénario ---------- */
function majModele() {
  const h = radio("modele") === "historique";
  $("reglages-historique").hidden = !h;
  $("reglages-sauts").hidden = h;
}
document.querySelectorAll("input[name=modele]").forEach((r) => r.addEventListener("change", majModele));

/* ---------- SVG ---------- */
const NS = "http://www.w3.org/2000/svg";
function svg(w, h, label) {
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", `0 0 ${w} ${h}`);
  s.setAttribute("role", "img");
  s.setAttribute("aria-label", label);
  return s;
}
function el(parent, nom, attrs, texte) {
  const e = document.createElementNS(NS, nom);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (texte != null) e.textContent = texte;
  parent.appendChild(e);
  return e;
}
const chemin = (pts) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
function bande(xs, bas, haut) {
  return chemin(xs.map((x, i) => [x, haut[i]])) + " " + chemin(xs.map((x, i) => [x, bas[i]]).reverse()).replace("M", "L") + " Z";
}
function graduations(lo, hi, n = 5) {
  const pas0 = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(pas0)));
  const pas = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= pas0);
  const t = [];
  for (let v = Math.ceil(lo / pas) * pas; v <= hi + 1e-9; v += pas) t.push(v);
  return t;
}
function axeY(s, x0, x1, y, valeurs, format) {
  valeurs.forEach((v) => {
    el(s, "line", { x1: x0, x2: x1, y1: y(v), y2: y(v), stroke: "#E4E0D5" });
    el(s, "text", { x: x0 - 8, y: y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "#4A4B52", "font-family": "IBM Plex Mono, monospace" }, format(v));
  });
}

function grapheCours(q, coutMoyen, E) {
  const W = 680, H = 320, g = 70, d = 20, h = 16, b = 34;
  const s = svg(W, H, "Éventail des trajectoires simulées du cours du bitcoin");
  const n = q["50"].length, lo = Math.log(Math.min(...q["5"], coutMoyen) * 0.9), hi = Math.log(Math.max(...q["95"], coutMoyen) * 1.05);
  const x = (i) => g + (i / (n - 1)) * (W - g - d), y = (v) => h + (1 - (Math.log(v) - lo) / (hi - lo)) * (H - h - b);
  const ticks = [];
  for (const base of [1e3, 1e4, 1e5, 1e6]) for (const m of [1, 2, 5]) { const v = base * m; if (Math.log(v) >= lo && Math.log(v) <= hi) ticks.push(v); }
  axeY(s, g, W - d, y, ticks, compact);
  const xs = q["50"].map((_, i) => x(i));
  el(s, "path", { d: bande(xs, q["5"].map(y), q["95"].map(y)), fill: "#F3D9B8" });
  el(s, "path", { d: bande(xs, q["25"].map(y), q["75"].map(y)), fill: "#E3A35E" });
  el(s, "path", { d: chemin(xs.map((xx, i) => [xx, y(q["50"][i])])), fill: "none", stroke: "#7A3A04", "stroke-width": 3 });
  el(s, "line", { x1: g, x2: W - d, y1: y(coutMoyen), y2: y(coutMoyen), stroke: "#17181C", "stroke-dasharray": "5 5" });
  el(s, "text", { x: W - d, y: y(coutMoyen) - 6, "text-anchor": "end", "font-size": 11, fill: "#17181C" }, "prix de revient moyen");
  for (let k = 0; k <= E; k++) {
    el(s, "text", { x: x(12 * k), y: H - 10, "text-anchor": k === 0 ? "start" : "middle", "font-size": 12, fill: "#4A4B52", "font-family": "IBM Plex Mono, monospace" }, k === 0 ? "31/12/" + ANNEE_DEPART : String(ANNEE_DEPART + k));
  }
  return s;
}

function grapheHisto(h) {
  const W = 560, H = 250, g = 40, d = 16, haut = 16, b = 40;
  const s = svg(W, H, "Distribution de l'effet du bitcoin sur le résultat de l'exercice");
  const n = h.comptes.length, max = Math.max(...h.comptes), lo = h.bords[0], hi = h.bords[n];
  const x = (v) => g + ((v - lo) / (hi - lo)) * (W - g - d), y = (c) => haut + (1 - c / max) * (H - haut - b);
  el(s, "line", { x1: g, x2: W - d, y1: H - b, y2: H - b, stroke: "#C9C4B6" });
  for (let i = 0; i < n; i++) {
    const a = h.bords[i], z = h.bords[i + 1], contientZero = a <= 0 && z >= 0;
    el(s, "rect", { x: x(a) + 1, y: y(h.comptes[i]), width: Math.max(1, x(z) - x(a) - 2), height: H - b - y(h.comptes[i]),
      fill: contientZero ? "#17181C" : z <= 0 ? "#C2620A" : "#1F4E8C" });
  }
  if (lo < 0 && hi > 0) el(s, "text", { x: x(0), y: H - b + 16, "text-anchor": "middle", "font-size": 11, fill: "#17181C" }, "0 €");
  el(s, "text", { x: g, y: H - 6, "font-size": 11, fill: "#4A4B52", "font-family": "IBM Plex Mono, monospace" }, compact(lo));
  el(s, "text", { x: W - d, y: H - 6, "text-anchor": "end", "font-size": 11, fill: "#4A4B52", "font-family": "IBM Plex Mono, monospace" }, compact(hi));
  return s;
}

function grapheCapitaux(q, minimum, seuil) {
  const W = 560, H = 250, g = 64, d = 16, h = 16, b = 32;
  const s = svg(W, H, "Capitaux propres simulés comparés au minimum AMF et au seuil de 130 %");
  const n = q["50"].length, vals = [...q["5"], ...q["95"], minimum, seuil];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const marge = (hi - lo) * 0.08; lo -= marge; hi += marge;
  const x = (i) => g + (i / (n - 1)) * (W - g - d), y = (v) => h + (1 - (v - lo) / (hi - lo)) * (H - h - b);
  axeY(s, g, W - d, y, graduations(lo, hi, 4), compact);
  const xs = q["50"].map((_, i) => x(i));
  el(s, "path", { d: bande(xs, q["5"].map(y), q["95"].map(y)), fill: "#D9E3F0" });
  el(s, "path", { d: chemin(xs.map((xx, i) => [xx, y(q["50"][i])])), fill: "none", stroke: "#1F4E8C", "stroke-width": 3 });
  el(s, "line", { x1: g, x2: W - d, y1: y(minimum), y2: y(minimum), stroke: "#B3261E", "stroke-width": 2 });
  el(s, "line", { x1: g, x2: W - d, y1: y(seuil), y2: y(seuil), stroke: "#B3261E", "stroke-dasharray": "6 5" });
  el(s, "text", { x: W - d, y: y(minimum) + 14, "text-anchor": "end", "font-size": 11, fill: "#B3261E" }, "minimum AMF");
  el(s, "text", { x: W - d, y: y(seuil) - 6, "text-anchor": "end", "font-size": 11, fill: "#B3261E" }, "130 %");
  for (let k = 0; k < n; k++) el(s, "text", { x: x(k), y: H - 8, "text-anchor": k === 0 ? "start" : "middle", "font-size": 12, fill: "#4A4B52", "font-family": "IBM Plex Mono, monospace" }, String(ANNEE_DEPART + k));
  return s;
}

/* Profil à l'échéance, pour 1 BTC couvert, cours initial = 100 %. Prime via le moteur. */
function grapheProfil() {
  const c = { ...parametres().couverture };
  c.strategie = c.strategie_affichee;
  let prime = 0;
  if (racine && c.strategie !== "aucune") {
    const vol = c.volatilite, r = c.taux;
    const callP = racine.prime_relative("call", c.k_call, vol, r, 1.0);
    const putP = c.strategie === "collar" ? racine.prime_relative("put", c.k_put, vol, r, 1.0) : 0;
    prime = putP - callP;
  }
  $("prime-texte").textContent = c.strategie === "aucune" ? "" :
    (prime >= 0 ? "Prime nette payée : " : "Prime nette encaissée : ") + pct(Math.abs(prime)) + " du cours";
  const W = 680, H = 280, g = 56, d = 20, h = 16, b = 40;
  const s = svg(W, H, "Valeur à l'échéance d'un bitcoin couvert comparée au bitcoin seul");
  const xs = [], sans = [], avec = [];
  for (let i = 0; i <= 120; i++) {
    const S = 0.2 + (i / 120) * 2.0;
    let v = S;
    if (c.strategie !== "aucune") v = S - Math.max(S - c.k_call, 0) + (c.strategie === "collar" ? Math.max(c.k_put - S, 0) : 0) - prime;
    xs.push(S); sans.push(S); avec.push(v);
  }
  const x = (S) => g + ((S - 0.2) / 2.0) * (W - g - d), y = (v) => h + (1 - (v - 0.1) / 2.2) * (H - h - b);
  axeY(s, g, W - d, y, [0.5, 1, 1.5, 2], (v) => Math.round(v * 100) + " %");
  el(s, "path", { d: chemin(xs.map((S, i) => [x(S), y(sans[i])])), stroke: "#8C8A83", "stroke-width": 2, "stroke-dasharray": "6 5", fill: "none" });
  if (c.strategie !== "aucune") el(s, "path", { d: chemin(xs.map((S, i) => [x(S), y(avec[i])])), stroke: "#C2620A", "stroke-width": 3, fill: "none" });
  const marque = (k, t) => { el(s, "line", { x1: x(k), x2: x(k), y1: h, y2: H - b, stroke: "#1F4E8C", "stroke-dasharray": "3 4" }); el(s, "text", { x: x(k) + 4, y: H - b + 16, "font-size": 12, fill: "#4A4B52" }, t); };
  if (c.strategie === "collar") marque(c.k_put, `put ${Math.round(c.k_put * 100)} %`);
  if (c.strategie !== "aucune") marque(c.k_call, `call ${Math.round(c.k_call * 100)} %`);
  el(s, "text", { x: W / 2, y: H - 6, "text-anchor": "middle", "font-size": 12, fill: "#4A4B52" }, "Cours à l'échéance, en % du cours d'ouverture");
  const leg = document.createElement("div");
  leg.className = "legende";
  leg.innerHTML = `<span><span class="pastille" style="background:#8C8A83"></span>bitcoin seul</span>` +
    (c.strategie !== "aucune" ? `<span><span class="pastille" style="background:#C2620A"></span>avec ${c.strategie === "collar" ? "collar" : "calls vendus"}, prime comprise</span>` : "");
  const box = $("graphe-profil");
  box.replaceChildren(s, leg);
}
document.querySelectorAll("input[name=strategie], #k_put, #k_call, #vol_implicite, #taux_options").forEach((e) => e.addEventListener("input", () => { try { grapheProfil(); } catch (_) {} }));

/* ---------- rendu des résultats ---------- */
function afficher() {
  const r = resultats, s = r.synthese, E = s.exercices.length;
  const l = lots(), coutMoyen = l.reduce((a, [q, p]) => a + q * p, 0) / l.reduce((a, [q]) => a + q, 0);
  $("graphe-cours").replaceChildren(grapheCours(r.eventail_cours, coutMoyen, E));
  $("table-cours").innerHTML = s.exercices.map((a, k) => `<tr><td>31/12/${a}</td>${["5", "25", "50", "75", "95"].map((p) => `<td>${euros(s.cours_quantiles[p][k])}</td>`).join("")}</tr>`).join("");
  $("sous-titre-resultats").textContent = `${nf.format(s.n_trajectoires)} trajectoires · exercices ${s.exercices[0]} à ${s.exercices[E - 1]} · ${resultats.strategie === "aucune" ? "sans protection" : resultats.strategie === "collar" ? "avec collar" : "avec calls couverts"} · ventes seulement pour payer l'impôt ou les options`;
  const sel = $("annee-histo"), choisi = sel.value;
  sel.innerHTML = s.exercices.map((a, k) => `<option value="${k}">${a}</option>`).join("");
  if (choisi && +choisi < E) sel.value = choisi;
  afficherLecture();
  afficherHisto();
  $("graphe-capitaux").replaceChildren(grapheCapitaux(r.capitaux_propres, s.minimum_amf, s.seuil_liquide));

  const A = r.comparaison.A, B = r.comparaison.B;
  const ligne = (nom, a, b, f, ecart = true) => `<tr><td>${nom}</td><td>${f(a)}</td><td>${f(b)}</td><td>${ecart && a != null && b != null ? f(b - a) : "—"}</td></tr>`;
  $("table-comparaison").innerHTML =
    ligne(`IS cumulé ${s.exercices[0]}–${s.exercices[E - 1]}, médiane`, A.impot_cumule_median, B.impot_cumule_median, euros) +
    ligne("IS cumulé, 95e centile", A.impot_cumule_p95, B.impot_cumule_p95, euros) +
    ligne("Probabilité de vente forcée", A.proba_vente_forcee, B.proba_vente_forcee, pct) +
    ligne("Année la plus probable de la vente", A.annee_vente_probable, B.annee_vente_probable, (v) => v ?? "—", false) +
    ligne("Fonds propres sous le minimum AMF", A.proba_sous_minimum, B.proba_sous_minimum, pct) +
    ligne("Trésorerie sous le seuil de 130 %", A.proba_sous_seuil_liquide, B.proba_sous_seuil_liquide, pct);

  const P = r.protections, cols = ["aucune", "collar", "calls"];
  const lp = (nom, cle, f) => `<tr><td>${nom}</td>${cols.map((c) => `<td>${f(P[c][cle])}</td>`).join("")}</tr>`;
  $("table-protections").innerHTML =
    lp("Fonds propres sous le minimum AMF", "proba_sous_minimum", pct) +
    lp("Provision maximale, 95e centile", "provision_max_p95", euros) +
    lp("Vente forcée (lecture B)", "proba_vente_forcee_B", pct) +
    lp("Prime nette encaissée par an, médiane", "prime_nette_par_an", euros) +
    lp("Hausse abandonnée sur la période, médiane", "hausse_abandonnee_mediane", euros);
}

function afficherLecture() {
  if (!resultats) return;
  const c = resultats.comparaison[lectureAffichee], s = resultats.synthese;
  $("k-minimum").textContent = pct(c.proba_sous_minimum);
  $("k-seuil").textContent = pct(c.proba_sous_seuil_liquide);
  $("k-vente").textContent = pct(c.proba_vente_forcee);
  $("k-vente-note").textContent = c.annee_vente_probable ? `surtout en ${c.annee_vente_probable}, pour payer l'IS ou les options` : "pour payer l'IS ou les options";
  $("k-provision").textContent = euros(s.provision_max_quantiles[0]);
  $("k-provision-note").textContent = `95e centile : ${euros(s.provision_max_quantiles[1])}`;
  document.querySelectorAll("[data-lecture]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.lecture === lectureAffichee));
}
document.querySelectorAll("[data-lecture]").forEach((b) => b.addEventListener("click", () => { lectureAffichee = b.dataset.lecture; afficherLecture(); }));

function afficherHisto() {
  const k = +$("annee-histo").value || 0, h = resultats.histogrammes_resultat_btc[k];
  $("graphe-histo").replaceChildren(grapheHisto(h));
  $("histo-note").innerHTML = `<span class="pastille" style="background:#17181C"></span>Classe de 0 € : ${pct(h.part_zero)} des trajectoires ont un effet nul (bitcoin au-dessus du coût, gain au 4752). ` +
    `<span class="pastille" style="background:#C2620A"></span>pertes (provisions, cessions) <span class="pastille" style="background:#1F4E8C;margin-left:8px"></span>gains réalisés et reprises. Lecture ${resultats.lecture}.`;
}
$("annee-histo").addEventListener("change", afficherHisto);

/* ---------- lancement ---------- */
async function lancer() {
  let p;
  try { p = parametres(); } catch (e) { etat(e.message, true); return; }
  const boutons = document.querySelectorAll(".lancer");
  boutons.forEach((b) => (b.disabled = true));
  etat(`Calcul de ${nf.format(p.scenario.n_trajectoires)} trajectoires…`);
  await new Promise((r) => setTimeout(r, 30));
  try {
    const t0 = performance.now();
    resultats = JSON.parse(moteur.lancer(JSON.stringify(p)));
    resultats.lecture = p.lecture_fiscale;
    resultats.strategie = p.couverture.strategie;
    lectureAffichee = p.lecture_fiscale;
    afficher();
    etat(`Simulation terminée en ${((performance.now() - t0) / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s.`);
  } catch (e) {
    etat("Erreur de calcul : " + (e.message || e).toString().split("\n").filter(Boolean).pop(), true);
  } finally {
    boutons.forEach((b) => (b.disabled = false));
  }
}
document.querySelectorAll(".lancer").forEach((b) => b.addEventListener("click", async () => {
  await lancer();
  if (resultats && b.closest("#scenarios")) $("graphe-cours").scrollIntoView({ block: "nearest" });
}));

/* ---------- exemple des 3 BTC ---------- */
$("ouvrir-yadan").addEventListener("click", () => {
  if (!moteur) return;
  const ex = JSON.parse(moteur.exemple_yadan());
  const bloc = (titre, note, d) => `<div class="carte" style="padding:0"><div style="padding:16px 18px 4px"><h2>${titre}</h2><p class="aide" style="margin:0">${note}</p></div>
    <div style="overflow-x:auto"><table><thead><tr><th scope="col">Date</th><th scope="col">Compte</th><th scope="col">Libellé</th><th scope="col">Débit</th><th scope="col">Crédit</th></tr></thead><tbody>
    ${d.journal.map((e) => `<tr><td>${e.date}</td><td>${e.compte}</td><td class="texte-cell">${e.libelle}</td><td>${e.debit ? euros(e.debit) : ""}</td><td>${e.credit ? euros(e.credit) : ""}</td></tr>`).join("")}
    </tbody></table></div><p style="padding:12px 18px;margin:0">Écart au ${d.cloture.ecart >= 0 ? "4752" : "4742"} : <b>${euros(Math.abs(d.cloture.ecart))}</b> · effet sur le résultat : <b>${euros(d.effet_resultat)}</b></p></div>`;
  $("yadan-contenu").innerHTML =
    bloc("Lecture du texte", "Frais en charges (art. 619-10), gain latent au 4752 (art. 619-12).", ex.texte) +
    bloc("Lecture de l'article", "Frais inclus dans le coût : on retrouve les 12 156 € publiés. Le gain reste toutefois hors résultat.", ex.article);
  $("yadan").showModal();
});
$("fermer-yadan").addEventListener("click", () => $("yadan").close());

/* ---------- démarrage ---------- */
async function demarrer() {
  try {
    py = await loadPyodide();
    etat("Chargement de numpy…");
    await py.loadPackage("numpy");
    py.FS.mkdirTree("/home/pyodide/tresorerie_btc");
    for (const m of MODULES) {
      const rep = await fetch(`py/tresorerie_btc/${m}.py`);
      if (!rep.ok) throw new Error(`module ${m} introuvable`);
      py.FS.writeFile(`/home/pyodide/tresorerie_btc/${m}.py`, await rep.text());
    }
    moteur = py.pyimport("tresorerie_btc.interface");
    racine = py.pyimport("tresorerie_btc");
    try {
      const rep = await fetch("data/btc_eur_quotidien.csv");
      if (!rep.ok) throw new Error();
      const info = moteur.charger_historique(await rep.text()).toJs({ dict_converter: Object.fromEntries });
      $("modele-historique").checked = true;
      $("cours_depart").value = Math.round(info.dernier_cours);
      $("aide-cours").textContent = `Dernier cours de clôture connu : ${euros(info.dernier_cours)} le ${info.fin} (Bitstamp)`;
      $("info-historique").textContent = `${nf.format(info.n)} cours quotidiens BTC/EUR, du ${info.debut} au ${info.fin}, source Bitstamp. Les trajectoires héritent de la tendance de cette période, y compris la forte hausse des premières années.`;
      $("source-donnees").textContent = `Historique BTC/EUR : Bitstamp, du ${info.debut} au ${info.fin}.`;
    } catch (_) {
      $("modele-historique").disabled = true;
      $("modele-historique").closest("label").title = "Historique indisponible";
      $("aide-cours").textContent = "Historique indisponible : saisissez le cours BTC/EUR.";
    }
    majModele();
    majMinimum();
    grapheProfil();
    document.querySelectorAll(".lancer").forEach((b) => (b.disabled = false));
    etat("Moteur prêt. Réglez les paramètres puis lancez la simulation (écran 2).");
  } catch (e) {
    etat("Le moteur Python n'a pas pu se charger : " + e.message, true);
  }
}
majModele();
grapheProfil();
demarrer();

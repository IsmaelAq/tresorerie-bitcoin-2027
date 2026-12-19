/* Tests de l'interface : la page réelle dans jsdom, le moteur Python réel (CPython) à la place du Web Worker.
   Échoue si une erreur JavaScript survient, si une clé de traduction brute s'affiche, ou si un parcours casse.
   Usage : node test.js <historique.csv> [--precalcul fichier.json] [--exporter fichier.json] */
"use strict";
const { JSDOM } = require("jsdom");
const fs = require("fs"), path = require("path"), { spawn } = require("child_process"), readline = require("readline");

const args = process.argv.slice(2);
const csv = args[0];
const opt = (nom) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : null; };
const precalcul = opt("--precalcul"), exporter = opt("--exporter");
const SITE = path.join(__dirname, "..", "site");

const py = spawn(process.env.PYTHON || "python3", [path.join(__dirname, "serveur.py"), csv]);
py.stderr.on("data", (d) => process.stderr.write("PY: " + d));
const rl = readline.createInterface({ input: py.stdout });
let info = null;
const attente = new Map();
rl.on("line", (l) => { const m = JSON.parse(l); if (m.id === 0) info = m.info; else attente.get(m.id)(m); });

const html = fs.readFileSync(path.join(SITE, "index.html"), "utf8").replace(/<script src="[^"]+"><\/script>/g, "");
const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true, url: "https://exemple.test/" });
const w = dom.window, d = w.document;
const erreurs = [];
w.addEventListener("error", (e) => erreurs.push(String(e.message || e.error)));
w.console.error = (...x) => erreurs.push("console.error: " + x.join(" "));
w.matchMedia = (q) => ({ matches: /min-width: 901px/.test(q), addEventListener() {} });
const delaiMoteur = precalcul ? 2500 : 50;   // avec précalcul, le moteur arrive après le premier affichage
class FauxWorker {
  constructor() { setTimeout(() => { const go = () => (info ? this.onmessage({ data: { type: "pret", historique: info } }) : setTimeout(go, 50)); go(); }, delaiMoteur); }
  postMessage(m) {
    attente.set(m.id, (r) => this.onmessage({ data: r.erreur ? { type: "erreur", id: m.id, message: r.erreur } : { type: "resultat", id: m.id, resultat: r.resultat } }));
    py.stdin.write(JSON.stringify(m) + "\n");
  }
}
w.Worker = FauxWorker;
w.fetch = async (url) => {
  if (String(url).includes("precalcul.json") && precalcul) { const t = fs.readFileSync(precalcul, "utf8"); return { ok: true, json: async () => JSON.parse(t) }; }
  return { ok: false, json: async () => ({}) };
};
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { this.open = false; };
w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {};
w.print = () => {}; w.prompt = () => "Test"; w.confirm = () => true;
w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
// ECharts réel si disponible (rendu SVG) : les graphiques sont alors aussi exercés.
let echartsCharge = false;
try {
  const ec = fs.readFileSync(require.resolve("echarts/dist/echarts.min.js"), "utf8");
  // jsdom n'a pas de canvas : ECharts ne s'en sert que pour mesurer le texte.
  w.HTMLCanvasElement.prototype.getContext = () => ({ font: "", measureText: (x) => ({ width: String(x).length * 6.5 }) });
  Object.defineProperty(w.HTMLElement.prototype, "clientWidth", { get() { return 800; } });
  Object.defineProperty(w.HTMLElement.prototype, "clientHeight", { get() { return 300; } });
  w.eval(ec); echartsCharge = !!w.echarts;
} catch (_) { echartsCharge = false; }

const code = ["i18n.js", "methodologie.js", "graphiques.js", "feuille.js", "presentation.js", "app.js"]
  .map((f) => fs.readFileSync(path.join(SITE, "js", f), "utf8").replace('"use strict";', "")).join("\n;\n")
  + "\n;window.__test = { etat: () => etat, parametresMoteur, DEFAUTS, echelleCurseur, proba };";
try { w.eval(code); } catch (e) { erreurs.push("chargement : " + e.stack); }

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const texte = (id) => (d.getElementById(id) || { textContent: "" }).textContent.replace(/\s+/g, " ").trim();
const echecs = [];
const verifier = (cond, message) => { if (!cond) echecs.push(message); else console.log("  ok  " + message); };
const PREFIXES = "tb|piste|onglet|ana|liq|sens|meth|sim|res|inv|jr|opt|pol|dec|ouv|lire|rapc|stress|couv|info|p|hero|pres|cat|nav|etat|mode|commun|assistant";
const clesBrutes = () => [...new Set((d.body.innerHTML.match(new RegExp(`>[^<]*\\b(?:${PREFIXES})\\.[a-z_0-9]+(?:\\.[a-z_0-9]+)*\\s*<`, "g")) || []))].slice(0, 10);
async function attendreQue(cond, ms = 30000) { const t0 = Date.now(); while (!cond() && Date.now() - t0 < ms) await attendre(100); return cond(); }
const T = () => w.__test;

(async () => {
  console.log(`Tests de l'interface (ECharts ${echartsCharge ? "chargé" : "absent : graphiques SVG de secours"})`);
  if (precalcul) {
    await attendre(800);
    verifier(!!T().etat().resultats && !T().etat().pret, "précalcul : résultats affichés avant que le moteur soit prêt");
    verifier(/Calcul complet|Full calculation/.test(texte("hero")), "précalcul : le chiffre héros vient du calcul complet");
  }
  verifier(await attendreQue(() => T().etat().resultats && T().etat().inverse && T().etat().politiques && !T().etat().calcul, 60000), "premier calcul complet terminé");

  if (exporter) {
    fs.writeFileSync(exporter, JSON.stringify(T().parametresMoteur(), null, 2) + "\n");
    console.log("Paramètres par défaut exportés : " + exporter);
  } else {
    const ref = JSON.parse(fs.readFileSync(path.join(SITE, "data", "parametres_defaut.json"), "utf8"));
    const actuel = T().parametresMoteur();
    const sansCours = (p) => JSON.stringify({ ...p, cours_depart: 0, scenario: { ...p.scenario, modele: "" } });
    verifier(sansCours(actuel) === sansCours(ref), "site/data/parametres_defaut.json correspond aux valeurs par défaut de l'interface");
  }

  // Vue d'ensemble
  verifier(texte("hero-texte").length > 40, "chiffre héros affiché");
  verifier(!d.getElementById("exemple-type").hidden && /fictif/.test(texte("hero")), "exemple signalé comme fictif");
  verifier(d.querySelector(".hero-dp"), "double peine affichée (part des revenus liée au bitcoin par défaut)");
  verifier(d.querySelector(".position-simple"), "mode Simplifié : position en quantité + prix de revient moyen");
  verifier(!d.querySelector("#champs-tableau table"), "mode Simplifié : pas de tableau des achats");
  verifier(clesBrutes().length === 0, "vue d'ensemble FR : aucune clé brute " + clesBrutes().join(" "));

  // Curseur logarithmique : 400 M€ se règle précisément
  const e = T().echelleCurseur("encours_geres", 4e8);
  const pos = e.vers(4e8);
  verifier(Math.abs(e.depuis(pos) - 4e8) / 4e8 < 0.03 && pos > 300 && pos < 700, `curseur log : 400 M€ au milieu de la course (position ${pos}/1000)`);
  verifier(T().proba(0, 5000).startsWith("<"), "probabilité nulle affichée « < 0,1 % »");

  // Saisie : aperçu en direct
  const champ = d.querySelector("#f-capitaux_propres");
  champ.value = "1 000 000"; champ.dispatchEvent(new w.Event("input"));
  verifier(await attendreQue(() => /Aperçu|Live/.test(texte("hero")), 15000), "aperçu en direct après une saisie");
  verifier(d.getElementById("exemple-type").hidden, "mention « exemple fictif » retirée après modification");
  const q = d.querySelector("#f-quantite");
  q.value = "30"; q.dispatchEvent(new w.Event("input"));
  verifier(T().etat().params.lots.length === 1 && T().etat().params.lots[0][0] === 30, "position simplifiée : les achats sont regroupés en un seul");

  // Mode avancé
  d.querySelector('[data-mode="expert"]').click(); await attendre(200);
  verifier(d.querySelector("#champs-tableau table"), "mode Avancé : tableau des achats");
  verifier(clesBrutes().length === 0, "mode Avancé : aucune clé brute " + clesBrutes().join(" "));
  d.querySelector('[data-mode="simplifie"]').click(); await attendre(200);

  // Onglets d'analyse (recalcul automatique après modification)
  w.location.hash = "analyse/stress"; await attendre(300);
  verifier(await attendreQue(() => !T().etat().modifie && !T().etat().calcul, 60000), "analyse : recalcul automatique des hypothèses modifiées");
  for (const o of ["stress", "sensibilite", "liquidite", "couverture", "politiques"]) {
    w.location.hash = "analyse/" + o; await attendre(400);
    const panneau = d.getElementById("vue-" + o);
    verifier(panneau && panneau.textContent.length > 100, `onglet ${o} rendu`);
    if (echartsCharge && o !== "liquidite") verifier(panneau.querySelector("svg"), `onglet ${o} : graphique`);
    if (o !== "sensibilite") verifier([...panneau.querySelectorAll(".tableau")].every((x) => x.closest("details")), `onglet ${o} : tableaux repliés en Simplifié`);
    verifier(clesBrutes().length === 0, `onglet ${o} : aucune clé brute ` + clesBrutes().join(" "));
  }
  w.location.hash = "methodologie"; await attendre(300);
  verifier(texte("vue-methodologie").length > 500, "méthodologie rendue");
  w.location.hash = "simulation"; await attendre(300);
  verifier(d.querySelector("#f-part_revenus_btc"), "simulation : champ « part des revenus liée au bitcoin »");

  // Cas « trou d'air » : lien direct, alerte avant la vente forcée
  w.location.hash = "cas/trou-air"; await attendre(300);
  verifier(await attendreQue(() => T().etat().stress && T().etat().stress.scenarios.trou_air && !T().etat().calcul, 60000), "cas trou d'air : calcul lancé par le lien");
  await attendre(400);
  const ta = T().etat().stress.scenarios.trou_air;
  verifier(ta.mois_alerte_tresorerie === 3 && ta.mois_vente_forcee === 4 && ta.marge_reglementaire > 0, `cas trou d'air : alerte en mars, vente en avril, clôture au-dessus du minimum (${ta.mois_alerte_tresorerie}, ${ta.mois_vente_forcee})`);
  verifier(/alerte en mars 2027, vente forcée en avr\. 2027/.test(texte("treso-mois-texte")), "cas trou d'air : phrase lisible pour le lecteur (" + texte("treso-mois-texte").slice(0, 160) + ")");
  verifier(!echartsCharge || d.querySelector("#g-treso-mois svg"), "cas trou d'air : graphique de trésorerie mensuelle");

  // Feuille de route IA
  w.location.hash = "feuille"; await attendre(400);
  verifier(d.querySelectorAll("#vue-feuille .chantier").length === 6, "feuille de route : six chantiers");
  verifier(!echartsCharge || d.querySelector("#g-feuille svg"), "feuille de route : matrice valeur × faisabilité");
  verifier(clesBrutes().length === 0, "feuille de route : aucune clé brute " + clesBrutes().join(" "));

  // Présentation
  w.location.hash = "presentation"; await attendre(300);
  const pres = d.getElementById("presentation");
  verifier(!pres.hidden && /1 \/ 5/.test(pres.textContent), "présentation ouverte sur l'écran 1");
  for (let i = 0; i < 4; i++) d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "ArrowRight" }));
  verifier(/5 \/ 5/.test(pres.textContent), "présentation : navigation au clavier jusqu'à l'écran 5");
  verifier(clesBrutes().length === 0, "présentation : aucune clé brute " + clesBrutes().join(" "));
  d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape" }));
  verifier(pres.hidden, "présentation : Échap pour quitter");

  // Anglais
  d.querySelector('[data-langue="en"]').click(); await attendre(300);
  for (const h of ["tableau", "analyse/couverture", "simulation", "feuille", "presentation"]) {
    w.location.hash = h; await attendre(300);
    verifier(clesBrutes().length === 0, `EN ${h} : aucune clé brute ` + clesBrutes().join(" "));
  }
  verifier(/Present/.test(d.body.textContent), "EN : textes traduits");
  w.location.hash = "feuille"; await attendre(300);
  verifier(/AI roadmap for Melanion/.test(texte("vue-feuille")), "EN : feuille de route traduite");

  verifier(erreurs.length === 0, "aucune erreur JavaScript" + (erreurs.length ? " : " + erreurs.slice(0, 5).join(" | ") : ""));
  py.kill();
  if (echecs.length) { console.error("\nÉCHECS :\n- " + echecs.join("\n- ")); process.exit(1); }
  console.log("\nTous les tests de l'interface passent.");
  process.exit(0);
})().catch((e) => { console.error(e); py.kill(); process.exit(1); });

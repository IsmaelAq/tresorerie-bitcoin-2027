/* Moteur Python dans un Web Worker : l'interface reste réactive pendant les calculs. */
"use strict";

importScripts("https://cdn.jsdelivr.net/pyodide/v0.29.5/full/pyodide.js");

const MODULES = ["__init__", "amf", "comptes", "fiscal", "options", "scenarios", "simulation", "stress", "analyses", "interface"];
let interfacePy = null;

async function demarrer() {
  self.postMessage({ type: "etat", cle: "etat.chargement" });
  // Téléchargements en parallèle : modules Python et historique pendant que Pyodide et numpy se chargent.
  const sources = Promise.all(MODULES.map(async (m) => {
    const rep = await fetch(`../py/tresorerie_btc/${m}.py`);
    if (!rep.ok) throw new Error(`module ${m} introuvable`);
    return [m, await rep.text()];
  }));
  const csv = fetch("../data/btc_eur_quotidien.csv").then((r) => (r.ok ? r.text() : null)).catch(() => null);
  const py = await loadPyodide({ packages: ["numpy"] });
  self.postMessage({ type: "etat", cle: "etat.numpy" });
  py.FS.mkdirTree("/home/pyodide/tresorerie_btc");
  for (const [m, texte] of await sources) py.FS.writeFile(`/home/pyodide/tresorerie_btc/${m}.py`, texte);
  interfacePy = py.pyimport("tresorerie_btc.interface");
  let historique = null;
  try {
    const texte = await csv;
    if (texte) historique = JSON.parse(JSON.stringify(interfacePy.charger_historique(texte).toJs({ dict_converter: Object.fromEntries })));
  } catch (_) { historique = null; }
  self.postMessage({ type: "pret", historique });
}
const pret = demarrer().catch((e) => self.postMessage({ type: "echec", message: String(e && e.message || e) }));

const FONCTIONS = ["lancer", "stress", "sensibilite", "evaluer_exigence", "exemple_yadan", "primes", "journal", "inverse", "optimiser", "politiques", "apercu"];
self.onmessage = async (ev) => {
  const { id, fonction, parametres } = ev.data;
  await pret;
  try {
    if (!interfacePy || !FONCTIONS.includes(fonction)) throw new Error("moteur indisponible");
    const sortie = fonction === "exemple_yadan" ? interfacePy.exemple_yadan() : interfacePy[fonction](JSON.stringify(parametres));
    self.postMessage({ type: "resultat", id, resultat: JSON.parse(sortie) });
  } catch (e) {
    const texte = String(e && e.message || e).split("\n").filter(Boolean).pop();
    self.postMessage({ type: "erreur", id, message: texte });
  }
};

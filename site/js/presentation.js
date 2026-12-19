/* Mode présentation : cinq écrans plein écran pour raconter le résultat en deux minutes.
   Les chiffres viennent du dernier calcul (ou de l'aperçu en direct) : rien n'est écrit en dur. */
"use strict";

let diapo = 0;
const N_DIAPOS = 5;

function contenuDiapos() {
  const d = donneesTableau();
  const ex = etat.exigence;
  const bas = d && d.inverse && d.inverse.minimum.baisse;
  const st = d && d.stress;
  const sc = st && (st.krach_reprise || st.severe);
  const dp = d && d.dp;
  const attente = `<p class="pres-attente">${t("pres.attente")}</p>`;
  const fictif = estExempleType() ? `<p class="pres-fictif">${t("pres.fictif")}</p>` : "";
  const seuilTxt = (x) => (x != null ? "-" + pct(-x, 0) : t("hero.dp.aucun"));
  return [
    `<p class="pres-etape">1 / ${N_DIAPOS}</p><h2>${t("pres.1.titre")}</h2>
     <ul class="pres-liste"><li>${t("pres.1.a")}</li><li>${t("pres.1.b")}</li><li>${t("pres.1.c", { m: ex ? compact(ex.minimum) : "…" })}</li></ul>
     <p class="pres-source">${t("pres.1.source")}</p>`,
    `<p class="pres-etape">2 / ${N_DIAPOS}</p><h2>${t("pres.2.titre")}</h2>
     ${d ? `<div class="pres-geant ${niveau("proba", d.pMin)}">${bas ? "-" + pct(-bas.choc, 0) : t("hero.aucun")}</div>
       <p class="pres-sous">${bas ? t("pres.2.seuil", { p: compact(bas.cours) }) : t("hero.resiste")}</p>
       <div class="pres-chiffres"><div><b>${proba(d.pMin, d.n)}</b><span>${t("hero.l.pmin", { e: d.E })}</span></div>
       <div><b>${proba(d.pVente, d.n)}</b><span>${t("hero.l.pvente")}</span></div>
       <div><b>${compact(d.margeP5)}</b><span>${t("tb.k.point_bas")}</span></div></div>${fictif}` : attente}`,
    `<p class="pres-etape">3 / ${N_DIAPOS}</p><h2>${t("pres.3.titre")}</h2>
     ${sc ? `<p class="pres-sous">${t(st.krach_reprise ? "pres.3.krach" : "pres.3.severe")}</p>
       <div class="pres-chiffres"><div><b>${compact(sc.provision)}</b><span>${t("stress.l.provision")}</span></div>
       <div><b>${compact(sc.fonds_propres_reglementaires)}</b><span>${t("rapc.fpr")}</span></div>
       <div class="${sc.marge_reglementaire < 0 ? "eleve" : ""}"><b>${compact(sc.marge_reglementaire)}</b><span>${t("rapc.marge")}</span></div>
       <div><b>${sc.btc_vendus > 0 ? nombre(sc.btc_vendus, 2) + " BTC" : "0"}</b><span>${t("stress.l.btc_vendus")}</span></div></div>` : attente}`,
    `<p class="pres-etape">4 / ${N_DIAPOS}</p><h2>${t("pres.4.titre")}</h2>
     ${dp ? `<p class="pres-sous">${t("pres.4.texte", { l: pct(dp.part, 0) })}</p>
       <div class="pres-duel"><div><span>${t("hero.dp.sans")}</span><b>${seuilTxt(dp.sans.seuil)}</b><small>${proba(dp.sans.proba_sous_minimum, d.n)} · ${t("hero.dp.pmin")}</small></div>
       <div class="eleve"><span>${t("hero.dp.avec", { l: pct(dp.part, 0) })}</span><b>${seuilTxt(dp.avec.seuil)}</b><small>${proba(dp.avec.proba_sous_minimum, d.n)} · ${t("hero.dp.pmin")}</small></div></div>`
      : `<p class="pres-sous">${t("pres.4.sans_lien")}</p>`}`,
    `<p class="pres-etape">5 / ${N_DIAPOS}</p><h2>${t("pres.5.titre")}</h2>
     <ul class="pres-liste"><li>${t("pres.5.a")}</li><li>${t("pres.5.b")}</li><li>${t("pres.5.c")}</li><li>${t("pres.5.d")}</li></ul>
     <p class="pres-source">github.com/IsmaelAq/tresorerie-bitcoin-2027 · DEMARCHE.md</p>
     <p><a class="pres-lien" href="#feuille">${t("pres.5.feuille")}</a></p>`,
  ];
}
function rendrePresentation() {
  const box = $("presentation");
  const diapos = contenuDiapos();
  box.innerHTML = `<div class="pres-cadre" role="dialog" aria-modal="true" aria-label="${echapper(t("pres.titre"))}">
    <button type="button" class="pres-fermer" aria-label="${echapper(t("pres.fermer"))}">✕</button>
    <section class="pres-diapo">${diapos[diapo]}</section>
    <nav class="pres-nav">
      <button type="button" class="btn secondaire" data-pres="-1" ${diapo === 0 ? "disabled" : ""}>← ${t("pres.precedent")}</button>
      <div class="pres-points">${diapos.map((_, i) => `<button type="button" aria-label="${i + 1}" aria-current="${i === diapo}" data-aller="${i}"></button>`).join("")}</div>
      <button type="button" class="btn accent" data-pres="1">${diapo === N_DIAPOS - 1 ? t("pres.terminer") : t("pres.suivant") + " →"}</button>
    </nav><p class="pres-clavier">${t("pres.clavier")}</p></div>`;
  box.querySelector(".pres-fermer").addEventListener("click", fermerPresentation);
  box.querySelectorAll("[data-pres]").forEach((b) => b.addEventListener("click", () => avancer(Number(b.dataset.pres))));
  box.querySelectorAll("[data-aller]").forEach((b) => b.addEventListener("click", () => { diapo = Number(b.dataset.aller); rendrePresentation(); }));
}
function avancer(pas) {
  if (diapo + pas >= N_DIAPOS) { fermerPresentation(); return; }
  diapo = Math.max(0, diapo + pas);
  rendrePresentation();
}
function ouvrirPresentation() {
  diapo = 0;
  $("presentation").hidden = false;
  document.body.classList.add("en-presentation");
  rendrePresentation();
  $("presentation").querySelector("[data-pres='1']").focus();
}
function fermerPresentation() {
  $("presentation").hidden = true;
  document.body.classList.remove("en-presentation");
  if (location.hash === "#presentation") history.replaceState(null, "", "#" + (etat.vue || "tableau"));
}
document.addEventListener("keydown", (e) => {
  if ($("presentation").hidden) return;
  if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); avancer(1); }
  else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); avancer(-1); }
  else if (e.key === "Escape") fermerPresentation();
});

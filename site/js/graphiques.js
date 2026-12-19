/* Graphiques SVG sans dépendance : éventails de quantiles, histogrammes, profil d'options, carte de chaleur. */
"use strict";

const SVGNS = "http://www.w3.org/2000/svg";
const COULEURS = {
  nuit: "#14233C", encre: "#1B2433", gris: "#5A6475", trait: "#E3E6EC", turquoise: "#0F8B8D",
  turquoiseClair: "#CDEBEA", turquoiseMoyen: "#7CC9C6", orange: "#C56A12", orangeClair: "#F6DFC4",
  rouge: "#B42318", bleuClair: "#DCE4F0", bleu: "#2F4B7C",
};

function svgElement(w, h, label) {
  const s = document.createElementNS(SVGNS, "svg");
  s.setAttribute("viewBox", `0 0 ${w} ${h}`);
  s.setAttribute("role", "img");
  s.setAttribute("aria-label", label);
  return s;
}
function trace(parent, nom, attrs, texte) {
  const e = document.createElementNS(SVGNS, nom);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (texte != null) e.textContent = texte;
  parent.appendChild(e);
  return e;
}
const ligne = (pts) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
function bande(xs, bas, haut) {
  return ligne(xs.map((x, i) => [x, haut[i]])) + " " + ligne(xs.map((x, i) => [x, bas[i]]).reverse()).replace("M", "L") + " Z";
}
function graduationsLineaires(lo, hi, n = 5) {
  const pas0 = (hi - lo) / n || 1, mag = Math.pow(10, Math.floor(Math.log10(pas0)));
  const pas = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= pas0);
  const t = [];
  for (let v = Math.ceil(lo / pas) * pas; v <= hi + 1e-9; v += pas) t.push(Math.abs(v) < 1e-9 ? 0 : v);
  return t;
}
function axeY(s, x0, x1, y, valeurs, format) {
  valeurs.forEach((v) => {
    trace(s, "line", { x1: x0, x2: x1, y1: y(v), y2: y(v), stroke: COULEURS.trait });
    trace(s, "text", { x: x0 - 8, y: y(v) + 4, "text-anchor": "end", class: "g-axe" }, format(v));
  });
}

/* Infobulle partagée : suit la souris et affiche les quantiles du point le plus proche. */
function infobulle(conteneur, s, W, xs, contenu) {
  const bulle = document.createElement("div");
  bulle.className = "infobulle";
  bulle.hidden = true;
  conteneur.style.position = "relative";
  conteneur.appendChild(bulle);
  const repere = trace(s, "line", { y1: 0, y2: 2000, stroke: COULEURS.gris, "stroke-dasharray": "2 3", visibility: "hidden" });
  const bouger = (ev) => {
    const r = s.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * W;
    let i = 0, best = Infinity;
    xs.forEach((v, j) => { if (Math.abs(v - x) < best) { best = Math.abs(v - x); i = j; } });
    repere.setAttribute("x1", xs[i]); repere.setAttribute("x2", xs[i]); repere.setAttribute("visibility", "visible");
    bulle.innerHTML = contenu(i);
    bulle.hidden = false;
    const px = (xs[i] / W) * r.width;
    bulle.style.left = Math.min(Math.max(px + 12, 0), r.width - 190) + "px";
    bulle.style.top = "8px";
  };
  s.addEventListener("pointermove", bouger);
  s.addEventListener("pointerleave", () => { bulle.hidden = true; repere.setAttribute("visibility", "hidden"); });
}

/**
 * Éventail de quantiles (clés "5","25","50","75","95").
 * opts : { log, etiquettesX(i) -> texte|null, lignes: [{valeur, couleur, texte, pointille}], format, libelle, couleurs, infobulle(i) }
 */
function grapheEventail(conteneur, q, opts) {
  const W = opts.largeur || 720, H = opts.hauteur || 320, g = 74, d = 18, h = 16, b = 34;
  const s = svgElement(W, H, opts.libelle);
  const n = q["50"].length;
  const extremes = [...q["5"], ...q["95"], ...(opts.lignes || []).map((l) => l.valeur)];
  let lo = Math.min(...extremes), hi = Math.max(...extremes);
  const log = opts.log && lo > 0;
  let y, ticks;
  if (log) {
    lo = Math.log(lo * 0.9); hi = Math.log(hi * 1.05);
    y = (v) => h + (1 - (Math.log(v) - lo) / (hi - lo)) * (H - h - b);
    ticks = [];
    for (const base of [1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8]) for (const m of [1, 2, 5]) { const v = base * m; if (Math.log(v) >= lo && Math.log(v) <= hi) ticks.push(v); }
  } else {
    const marge = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1; lo -= marge; hi += marge;
    y = (v) => h + (1 - (v - lo) / (hi - lo)) * (H - h - b);
    ticks = graduationsLineaires(lo, hi, 4);
  }
  const x = (i) => g + (i / Math.max(n - 1, 1)) * (W - g - d);
  axeY(s, g, W - d, y, ticks, opts.format);
  const xs = q["50"].map((_, i) => x(i));
  const c = opts.couleurs || [COULEURS.turquoiseClair, COULEURS.turquoiseMoyen, COULEURS.nuit];
  trace(s, "path", { d: bande(xs, q["5"].map(y), q["95"].map(y)), fill: c[0] });
  trace(s, "path", { d: bande(xs, q["25"].map(y), q["75"].map(y)), fill: c[1] });
  trace(s, "path", { d: ligne(xs.map((xx, i) => [xx, y(q["50"][i])])), fill: "none", stroke: c[2], "stroke-width": 2.5 });
  (opts.lignes || []).forEach((l) => {
    trace(s, "line", { x1: g, x2: W - d, y1: y(l.valeur), y2: y(l.valeur), stroke: l.couleur, "stroke-width": l.epaisseur || 1.5, ...(l.pointille ? { "stroke-dasharray": "6 5" } : {}) });
    trace(s, "text", { x: W - d, y: y(l.valeur) + (l.dessous ? 14 : -6), "text-anchor": "end", class: "g-note", fill: l.couleur }, l.texte);
  });
  for (let i = 0; i < n; i++) {
    const e = opts.etiquettesX(i);
    if (e != null) trace(s, "text", { x: x(i), y: H - 10, "text-anchor": i === 0 ? "start" : i === n - 1 ? "end" : "middle", class: "g-axe" }, e);
  }
  conteneur.replaceChildren(s);
  if (opts.infobulle) infobulle(conteneur, s, W, xs, opts.infobulle);
  return s;
}

/* Histogramme ; opts.seuil : ligne verticale (valeur, texte) ; classes colorées selon le signe. */
function grapheHistogramme(conteneur, hst, opts) {
  const W = 600, H = 260, g = 40, d = 16, haut = 18, b = 40;
  const s = svgElement(W, H, opts.libelle);
  const n = hst.comptes.length, max = Math.max(...hst.comptes, 1), lo = hst.bords[0], hi = hst.bords[n];
  const x = (v) => g + ((v - lo) / (hi - lo)) * (W - g - d), y = (c) => haut + (1 - c / max) * (H - haut - b);
  trace(s, "line", { x1: g, x2: W - d, y1: H - b, y2: H - b, stroke: "#C5CAD3" });
  for (let i = 0; i < n; i++) {
    const a = hst.bords[i], z = hst.bords[i + 1];
    const couleur = opts.couleur ? opts.couleur(a, z) : (a <= 0 && z >= 0 ? COULEURS.nuit : z <= 0 ? COULEURS.orange : COULEURS.turquoise);
    trace(s, "rect", { x: x(a) + 1, y: y(hst.comptes[i]), width: Math.max(1, x(z) - x(a) - 2), height: H - b - y(hst.comptes[i]), fill: couleur, rx: 1 });
  }
  if (opts.seuil != null && opts.seuil.valeur >= lo && opts.seuil.valeur <= hi) {
    trace(s, "line", { x1: x(opts.seuil.valeur), x2: x(opts.seuil.valeur), y1: haut - 6, y2: H - b, stroke: COULEURS.rouge, "stroke-width": 2 });
    trace(s, "text", { x: x(opts.seuil.valeur) + 4, y: haut + 4, class: "g-note", fill: COULEURS.rouge }, opts.seuil.texte);
  }
  trace(s, "text", { x: g, y: H - 10, class: "g-axe" }, opts.format(lo));
  trace(s, "text", { x: W - d, y: H - 10, "text-anchor": "end", class: "g-axe" }, opts.format(hi));
  if (lo < 0 && hi > 0) trace(s, "text", { x: x(0), y: H - b + 16, "text-anchor": "middle", class: "g-axe" }, opts.format(0));
  conteneur.replaceChildren(s);
  return s;
}

/* Profil à l'échéance pour 1 BTC couvert ; cours en fraction du cours d'ouverture. */
function grapheProfil(conteneur, c, prime, frais, textes) {
  const W = 720, H = 290, g = 58, d = 20, h = 16, b = 44;
  const s = svgElement(W, H, textes.libelle);
  const xs = [], sans = [], avec = [];
  const put = c.strategie === "puts" || c.strategie === "collar", call = c.strategie === "collar" || c.strategie === "calls";
  for (let i = 0; i <= 120; i++) {
    const S = 0.2 + (i / 120) * 2.0;
    let v = S;
    if (c.strategie !== "aucune") v = S - (call ? Math.max(S - c.k_call, 0) : 0) + (put ? Math.max(c.k_put - S, 0) : 0) - prime - frais;
    xs.push(S); sans.push(S); avec.push(v);
  }
  const x = (S) => g + ((S - 0.2) / 2.0) * (W - g - d), y = (v) => h + (1 - (v - 0.1) / 2.2) * (H - h - b);
  axeY(s, g, W - d, y, [0.5, 1, 1.5, 2], (v) => Math.round(v * 100) + " %");
  trace(s, "path", { d: ligne(xs.map((S, i) => [x(S), y(sans[i])])), stroke: "#8D96A6", "stroke-width": 2, "stroke-dasharray": "6 5", fill: "none" });
  if (c.strategie !== "aucune") trace(s, "path", { d: ligne(xs.map((S, i) => [x(S), y(avec[i])])), stroke: COULEURS.turquoise, "stroke-width": 3, fill: "none" });
  const marque = (k, txt) => {
    trace(s, "line", { x1: x(k), x2: x(k), y1: h, y2: H - b, stroke: COULEURS.nuit, "stroke-dasharray": "3 4" });
    trace(s, "text", { x: x(k) + 4, y: H - b + 16, class: "g-axe" }, txt);
  };
  if (put) marque(c.k_put, `put ${Math.round(c.k_put * 100)} %`);
  if (call) marque(c.k_call, `call ${Math.round(c.k_call * 100)} %`);
  trace(s, "text", { x: W / 2, y: H - 6, "text-anchor": "middle", class: "g-axe" }, textes.axe);
  conteneur.replaceChildren(s);
}

/* Carte de chaleur : valeurs[ligne][colonne], couleur(v, ligne, colonne) -> {fond, texte}. */
function carteChaleur(conteneur, lignes, colonnes, valeurs, couleur, format, textes) {
  const table = document.createElement("table");
  table.className = "chaleur";
  const cap = document.createElement("caption");
  cap.className = "sr-only";
  cap.textContent = textes.libelle;
  table.appendChild(cap);
  const thead = document.createElement("thead");
  thead.innerHTML = `<tr><th scope="col">${textes.coin}</th>${colonnes.map((c) => `<th scope="col">${c}</th>`).join("")}</tr>`;
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  valeurs.forEach((rang, i) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<th scope="row">${lignes[i]}</th>` + rang.map((v, j) => {
      const c = couleur(v, i, j);
      return `<td style="background:${c.fond};color:${c.texte}">${format(v, i, j)}</td>`;
    }).join("");
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  conteneur.replaceChildren(table);
}

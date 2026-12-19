/* Graphiques : ECharts (rendu SVG, imprimable) si la bibliothèque est chargée, sinon SVG fait main.
   Versions SVG de secours : éventails de quantiles, histogrammes, profil d'options, carte de chaleur. */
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
function grapheEventailSVG(conteneur, q, opts) {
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
function grapheHistogrammeSVG(conteneur, hst, opts) {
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
function grapheProfilSVG(conteneur, c, prime, frais, textes) {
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


/* ---------- ECharts ---------- */
const POLICE = "Inter, system-ui, sans-serif", MONO = "'IBM Plex Mono', ui-monospace, monospace";
const GRAPHES = new Set();
window.addEventListener("resize", () => GRAPHES.forEach((g) => {
  if (g.isDisposed() || !document.body.contains(g.getDom())) { if (!g.isDisposed()) g.dispose(); GRAPHES.delete(g); } else g.resize();
}));
function ecInit(conteneur, hauteur) {
  // Même conteneur : on garde l'instance pour que le graphique se transforme au lieu de se redessiner.
  const ancien = window.echarts.getInstanceByDom(conteneur);
  if (ancien && !ancien.isDisposed()) return ancien;
  conteneur.replaceChildren();
  conteneur.style.height = hauteur + "px";
  conteneur.style.width = "100%";
  const g = window.echarts.init(conteneur, null, { renderer: "svg" });
  GRAPHES.add(g);
  return g;
}
const AXE = {
  axisLine: { lineStyle: { color: "#C9CFD8" } }, axisTick: { show: false },
  axisLabel: { color: COULEURS.gris, fontFamily: MONO, fontSize: 11 },
  splitLine: { lineStyle: { color: "#EEF0F3" } },
};
const BULLE = {
  backgroundColor: COULEURS.nuit, borderWidth: 0, padding: [8, 10],
  textStyle: { color: "#fff", fontFamily: MONO, fontSize: 12 }, extraCssText: "border-radius:6px;box-shadow:none;",
};
function ligneRepere(l) {
  return { yAxis: l.valeur, lineStyle: { color: l.couleur, width: l.epaisseur || 1.5, type: l.pointille ? "dashed" : "solid" },
    label: { formatter: l.texte, position: "insideEndTop", color: l.couleur, fontFamily: POLICE, fontWeight: 600, fontSize: 11, ...(l.dessous ? { position: "insideEndBottom" } : {}) } };
}
/* Bande entre deux quantiles : un polygone, valable en échelle linéaire comme logarithmique. */
function serieBande(bas, haut, couleur) {
  return { type: "custom", silent: true, z: 1, data: [0], renderItem: (params, api) => {
    const pts = haut.map((v, i) => api.coord([i, v])).concat(bas.map((v, i) => api.coord([i, v])).reverse());
    return { type: "polygon", shape: { points: pts }, style: { fill: couleur } };
  } };
}

function grapheEventail(conteneur, q, opts) {
  if (!window.echarts) return grapheEventailSVG(conteneur, q, opts);
  const n = q["50"].length, c = opts.couleurs || [COULEURS.turquoiseClair, COULEURS.turquoiseMoyen, COULEURS.nuit];
  const extremes = [...q["5"], ...q["95"], ...(opts.lignes || []).map((l) => l.valeur)];
  const log = opts.log && Math.min(...extremes) > 0;
  const g = ecInit(conteneur, opts.hauteur || 320);
  const etiquettes = Array.from({ length: n }, (_, i) => opts.etiquettesX(i));
  g.setOption({
    animationDuration: 700, animationEasing: "cubicOut",
    grid: { left: 8, right: 16, top: 18, bottom: 8, containLabel: true },
    xAxis: { type: "category", boundaryGap: false, data: etiquettes.map((e) => e ?? ""), ...AXE, splitLine: { show: false },
      axisLabel: { ...AXE.axisLabel, interval: (i) => etiquettes[i] != null, hideOverlap: true } },
    yAxis: { type: log ? "log" : "value", scale: !log, ...AXE, axisLabel: { ...AXE.axisLabel, formatter: (v) => opts.format(v) },
      ...(log ? { min: Math.min(...extremes) * 0.9, max: Math.max(...extremes) * 1.05 } : {}) },
    tooltip: opts.infobulle ? { trigger: "axis", ...BULLE, axisPointer: { type: "line", lineStyle: { color: COULEURS.gris, type: "dashed" } },
      formatter: (ps) => opts.infobulle((ps.find((x) => x.seriesType === "line") || ps[0]).dataIndex) } : { show: false },
    series: [
      serieBande(q["5"], q["95"], c[0]),
      serieBande(q["25"], q["75"], c[1]),
      { type: "line", data: q["50"], symbol: "none", z: 3, lineStyle: { color: c[2], width: 2.5 }, itemStyle: { color: c[2] },
        markLine: { symbol: "none", silent: true, animation: false, data: (opts.lignes || []).map(ligneRepere) } },
    ],
  });
  conteneur.setAttribute("role", "img");
  conteneur.setAttribute("aria-label", opts.libelle);
  return g;
}

function grapheHistogramme(conteneur, hst, opts) {
  if (!window.echarts) return grapheHistogrammeSVG(conteneur, hst, opts);
  const n = hst.comptes.length;
  const donnees = hst.comptes.map((c, i) => [hst.bords[i], hst.bords[i + 1], c]);
  const couleur = (a, z) => (opts.couleur ? opts.couleur(a, z) : a <= 0 && z >= 0 ? COULEURS.nuit : z <= 0 ? COULEURS.orange : COULEURS.turquoise);
  const total = hst.comptes.reduce((x, y) => x + y, 0) || 1;
  const g = ecInit(conteneur, opts.hauteur || 260);
  g.setOption({
    animationDuration: 600,
    grid: { left: 8, right: 16, top: 26, bottom: 8, containLabel: true },
    xAxis: { type: "value", min: hst.bords[0], max: hst.bords[n], ...AXE, splitLine: { show: false },
      axisLabel: { ...AXE.axisLabel, formatter: (v) => opts.format(v), hideOverlap: true } },
    yAxis: { type: "value", ...AXE, axisLabel: { ...AXE.axisLabel, formatter: (v) => Math.round((v / total) * 100) + " %" } },
    tooltip: { trigger: "item", ...BULLE, formatter: (p) => `${opts.format(p.value[0])} → ${opts.format(p.value[1])}<br><b>${(p.value[2] / total * 100).toFixed(1).replace(".", ",")} %</b>` },
    series: [{ type: "custom", data: donnees, encode: { x: [0, 1], y: 2 }, renderItem: (params, api) => {
      const a = api.value(0), z = api.value(1), h = api.value(2);
      const p0 = api.coord([a, 0]), p1 = api.coord([z, h]);
      return { type: "rect", shape: { x: p0[0] + 1, y: p1[1], width: Math.max(1, p1[0] - p0[0] - 2), height: p0[1] - p1[1], r: [2, 2, 0, 0] },
        style: { fill: couleur(a, z) }, emphasis: { style: { opacity: 0.8 } } };
    },
    markLine: opts.seuil != null && opts.seuil.valeur >= hst.bords[0] && opts.seuil.valeur <= hst.bords[n] ? { symbol: "none", silent: true,
      data: [{ xAxis: opts.seuil.valeur, lineStyle: { color: COULEURS.rouge, width: 2, type: "solid" },
        label: { formatter: opts.seuil.texte, color: COULEURS.rouge, fontFamily: POLICE, fontWeight: 600, position: "end" } }] } : undefined }],
  });
  conteneur.setAttribute("role", "img");
  conteneur.setAttribute("aria-label", opts.libelle);
  return g;
}

function grapheProfil(conteneur, c, prime, frais, textes) {
  if (!window.echarts) return grapheProfilSVG(conteneur, c, prime, frais, textes);
  const put = c.strategie === "puts" || c.strategie === "collar", call = c.strategie === "collar" || c.strategie === "calls";
  const sans = [], avec = [];
  for (let i = 0; i <= 120; i++) {
    const S = 0.2 + (i / 120) * 2.0;
    let v = S;
    if (c.strategie !== "aucune") v = S - (call ? Math.max(S - c.k_call, 0) : 0) + (put ? Math.max(c.k_put - S, 0) : 0) - prime - frais;
    sans.push([S, S]); avec.push([S, v]);
  }
  const p100 = (v) => Math.round(v * 100) + " %";
  const reperes = [];
  if (put) reperes.push({ xAxis: c.k_put, label: { formatter: "put " + p100(c.k_put) } });
  if (call) reperes.push({ xAxis: c.k_call, label: { formatter: "call " + p100(c.k_call) } });
  const g = ecInit(conteneur, 290);
  g.setOption({
    animationDuration: 500,
    grid: { left: 8, right: 20, top: 18, bottom: 30, containLabel: true },
    xAxis: { type: "value", min: 0.2, max: 2.2, name: textes.axe, nameLocation: "middle", nameGap: 28, nameTextStyle: { color: COULEURS.gris, fontFamily: POLICE },
      ...AXE, splitLine: { show: false }, axisLabel: { ...AXE.axisLabel, formatter: p100 } },
    yAxis: { type: "value", min: 0, max: 2.4, ...AXE, axisLabel: { ...AXE.axisLabel, formatter: p100 } },
    tooltip: { trigger: "axis", ...BULLE, formatter: (ps) => `${p100(ps[0].value[0])}<br>` + ps.map((x) => `${x.marker}${p100(x.value[1])}`).join("<br>") },
    series: [
      { type: "line", data: sans, symbol: "none", lineStyle: { color: "#8D96A6", width: 2, type: "dashed" }, itemStyle: { color: "#8D96A6" } },
      ...(c.strategie !== "aucune" ? [{ type: "line", data: avec, symbol: "none", lineStyle: { color: COULEURS.turquoise, width: 3 }, itemStyle: { color: COULEURS.turquoise },
        markLine: { symbol: "none", silent: true, lineStyle: { color: COULEURS.nuit, type: "dotted" }, label: { color: COULEURS.nuit, fontFamily: MONO, fontSize: 11 }, data: reperes } }] : []),
    ],
  }, true);
  conteneur.setAttribute("role", "img");
  conteneur.setAttribute("aria-label", textes.libelle);
  return g;
}

/* ---------- Graphiques des onglets d'analyse (ECharts seulement : sans la bibliothèque, le tableau reste) ---------- */
/* Barres : categories, series [{nom, valeurs, couleur?(v)}], horizontal. */
function grapheBarres(conteneur, opts) {
  if (!window.echarts) { conteneur.hidden = true; return null; }
  const horiz = !!opts.horizontal;
  const g = ecInit(conteneur, opts.hauteur || Math.max(220, horiz ? 44 * opts.categories.length + 60 : 280));
  const axeCat = { type: "category", data: opts.categories, ...AXE, splitLine: { show: false },
    axisLabel: { ...AXE.axisLabel, fontFamily: POLICE, fontSize: 12, color: COULEURS.encre, width: horiz ? 170 : 90, overflow: "truncate", interval: 0 } };
  const axeVal = { type: "value", ...AXE, axisLabel: { ...AXE.axisLabel, formatter: (v) => opts.format(v), hideOverlap: true } };
  g.setOption({
    animationDuration: 600,
    legend: opts.series.length > 1 ? { top: 0, textStyle: { fontFamily: POLICE, color: COULEURS.gris }, itemWidth: 12, itemHeight: 8 } : undefined,
    grid: { left: 8, right: 24, top: opts.series.length > 1 ? 30 : horiz && opts.repere ? 28 : 12, bottom: 8, containLabel: true },
    xAxis: horiz ? axeVal : axeCat, yAxis: horiz ? { ...axeCat, inverse: true } : axeVal,
    tooltip: { trigger: "axis", ...BULLE, axisPointer: { type: "shadow" },
      formatter: (ps) => `<b>${ps[0].name}</b>` + ps.map((p) => `<br>${p.seriesName ? p.seriesName + " : " : ""}${opts.format(p.value)}`).join("") },
    series: opts.series.map((s, k) => ({
      name: s.nom, type: "bar", barMaxWidth: 34, data: s.valeurs.map((v) => ({ value: v,
        itemStyle: { color: s.couleur ? s.couleur(v) : [COULEURS.nuit, COULEURS.turquoise, COULEURS.orange][k % 3], borderRadius: horiz ? [0, 3, 3, 0] : [3, 3, 0, 0] } })),
      label: opts.etiquettes ? { show: true, position: horiz ? "right" : "top", formatter: (p) => opts.format(p.value), fontFamily: MONO, fontSize: 11, color: COULEURS.encre } : undefined,
      markLine: k === 0 && opts.repere ? { symbol: "none", silent: true, data: [{ [horiz ? "xAxis" : "yAxis"]: opts.repere.valeur,
        lineStyle: { color: COULEURS.rouge, width: 1.5 }, label: { formatter: opts.repere.texte, color: COULEURS.rouge, fontFamily: POLICE, fontWeight: 600,
          position: horiz ? "start" : "insideEndTop" } }] } : undefined,
    })),
  }, true);
  conteneur.setAttribute("role", "img"); conteneur.setAttribute("aria-label", opts.libelle);
  return g;
}
/* Lignes à deux axes : x numériques (catégories), series [{nom, valeurs, format, axe: 0|1, couleur}]. */
function grapheLignes(conteneur, opts) {
  if (!window.echarts) { conteneur.hidden = true; return null; }
  const g = ecInit(conteneur, opts.hauteur || 300);
  const axes = [0, 1].filter((a) => opts.series.some((s) => (s.axe || 0) === a));
  g.setOption({
    animationDuration: 600,
    legend: { top: 0, textStyle: { fontFamily: POLICE, color: COULEURS.gris }, itemWidth: 14, itemHeight: 8 },
    grid: { left: 8, right: 8, top: 34, bottom: 8, containLabel: true },
    xAxis: { type: "category", data: opts.x, ...AXE, splitLine: { show: false }, name: opts.nomX, nameLocation: "middle", nameGap: 26,
      nameTextStyle: { color: COULEURS.gris, fontFamily: POLICE } },
    yAxis: axes.map((a) => ({ type: "value", ...AXE, splitLine: { show: a === 0, ...AXE.splitLine },
      axisLabel: { ...AXE.axisLabel, formatter: (v) => opts.series.find((s) => (s.axe || 0) === a).format(v) } })),
    tooltip: { trigger: "axis", ...BULLE, formatter: (ps) => `<b>${ps[0].name}</b>` + ps.map((p) => `<br>${p.seriesName} : ${opts.series[p.seriesIndex].format(p.value)}`).join("") },
    series: opts.series.map((s) => ({ name: s.nom, type: "line", yAxisIndex: axes.indexOf(s.axe || 0), data: s.valeurs, smooth: false,
      symbol: "circle", symbolSize: 6, lineStyle: { width: 2.5, color: s.couleur }, itemStyle: { color: s.couleur },
      markLine: s.repereX != null ? { symbol: "none", silent: true, data: [{ xAxis: s.repereX, lineStyle: { color: COULEURS.gris, type: "dashed" },
        label: { formatter: s.repereTexte || "", color: COULEURS.gris, fontFamily: POLICE } }] } : undefined })),
  }, true);
  conteneur.setAttribute("role", "img"); conteneur.setAttribute("aria-label", opts.libelle);
  return g;
}
/* Carte de chaleur : lignes × colonnes, valeurs[i][j], échelle divergente autour de 0. */
function grapheChaleur(conteneur, opts) {
  if (!window.echarts) { conteneur.hidden = true; return null; }
  const g = ecInit(conteneur, opts.hauteur || 40 * opts.lignes.length + 90);
  const donnees = [];
  opts.valeurs.forEach((l, i) => l.forEach((v, j) => donnees.push([j, i, v])));
  const vals = donnees.map((d) => d[2]), m = Math.max(...vals.map(Math.abs), 1);
  g.setOption({
    animationDuration: 400,
    grid: { left: 8, right: 8, top: 8, bottom: 50, containLabel: true },
    xAxis: { type: "category", data: opts.colonnes, ...AXE, splitArea: { show: false }, name: opts.nomX, nameLocation: "middle", nameGap: 28,
      nameTextStyle: { color: COULEURS.gris, fontFamily: POLICE } },
    yAxis: { type: "category", data: opts.lignes, ...AXE, name: opts.nomY, nameTextStyle: { color: COULEURS.gris, fontFamily: POLICE } },
    visualMap: { min: -m, max: m, show: false, inRange: { color: [COULEURS.rouge, "#F4C7C3", "#F7F8FA", COULEURS.turquoiseClair, COULEURS.turquoise] } },
    tooltip: { ...BULLE, formatter: (p) => `${opts.nomY} ${opts.lignes[p.value[1]]} · ${opts.nomX} ${opts.colonnes[p.value[0]]}<br><b>${opts.format(p.value[2])}</b>` },
    series: [{ type: "heatmap", data: donnees, label: { show: true, formatter: (p) => opts.format(p.value[2]), fontFamily: MONO, fontSize: 10, color: COULEURS.encre },
      itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: 3 } }],
  }, true);
  conteneur.setAttribute("role", "img"); conteneur.setAttribute("aria-label", opts.libelle);
  return g;
}

/* Trésorerie mois par mois sur des trajectoires de stress : une ligne par scénario, le plancher,
   la première alerte (losange orange) et la première vente forcée (rond rouge). */
function grapheTresorerieMois(conteneur, series, opts) {
  if (!window.echarts) { conteneur.hidden = true; return null; }
  const g = ecInit(conteneur, 300);
  const couleurs = [COULEURS.nuit, COULEURS.turquoise];
  const x = Array.from({ length: 13 }, (_, i) => opts.mois(i));
  g.setOption({
    animationDuration: 600,
    legend: { top: 0, textStyle: { fontFamily: POLICE, color: COULEURS.gris }, itemWidth: 14, itemHeight: 8 },
    grid: { left: 8, right: 24, top: 34, bottom: 8, containLabel: true },
    xAxis: { type: "category", data: x, boundaryGap: false, ...AXE, splitLine: { show: false }, axisLabel: { ...AXE.axisLabel, hideOverlap: true } },
    yAxis: { type: "value", ...AXE, axisLabel: { ...AXE.axisLabel, formatter: (v) => opts.format(v) } },
    tooltip: { trigger: "axis", ...BULLE, formatter: (ps) => `<b>${ps[0].name}</b>` + ps.map((p) => `<br>${p.seriesName} : ${opts.format(p.value)}`).join("") },
    series: series.map((s, k) => {
      const d = s.donnees, pts = [];
      if (d.mois_alerte_tresorerie != null && d.mois_alerte_tresorerie <= 12)
        pts.push({ coord: [d.mois_alerte_tresorerie, d.tresorerie_mois[d.mois_alerte_tresorerie]], symbol: "diamond", symbolSize: 16,
          itemStyle: { color: COULEURS.orange }, label: { show: true, formatter: opts.textes.alerte, position: "top", color: COULEURS.orange, fontFamily: POLICE, fontWeight: 600, fontSize: 11 } });
      if (d.mois_vente_forcee != null && d.mois_vente_forcee <= 12)
        pts.push({ coord: [d.mois_vente_forcee, d.tresorerie_mois[d.mois_vente_forcee]], symbol: "circle", symbolSize: 13,
          itemStyle: { color: COULEURS.rouge }, label: { show: true, formatter: opts.textes.vente, position: "bottom", color: COULEURS.rouge, fontFamily: POLICE, fontWeight: 600, fontSize: 11 } });
      return { name: s.nom, type: "line", data: d.tresorerie_mois, symbol: "circle", symbolSize: 5, lineStyle: { width: 2.5, color: couleurs[k % 2] },
        itemStyle: { color: couleurs[k % 2] }, markPoint: { data: pts, silent: true },
        markLine: k === 0 ? { symbol: "none", silent: true, data: [{ yAxis: opts.plancher, lineStyle: { color: COULEURS.rouge, type: "dashed" },
          label: { formatter: opts.textes.plancher, position: "insideEndTop", color: COULEURS.rouge, fontFamily: POLICE, fontWeight: 600, fontSize: 11 } }] } : undefined };
    }),
  }, true);
  conteneur.setAttribute("role", "img"); conteneur.setAttribute("aria-label", opts.libelle);
  return g;
}

// Učení na vlastních šipkách: z potvrzených hodů spočítá, jak dlouhé šipky jsou a v jakém sklonu v terči drží.
// Vzorek = místo hrotu na terči a paprsek z kamery ke konci letky. Nezávisí na tom, kde telefon zrovna stojí.

import { hitAt } from './board.js';

export const BASE = [0, 0, 0.72, 0.1]; // obvyklá šipka: kolmo k terči, délka v poloměrech terče, rozptyl

/** Paprsek kamery bodem obrazu v souřadnicích terče: [Cx, Cy, Cz, dx, dy, dz]. */
export function ray(P, u, v) {
  const back = (a) => [P.R1, P.R2, P.R3].map((r) => r[0] * a[0] + r[1] * a[1] + r[2] * a[2]), C = back(P.t).map((e) => -e), d = back([(u - P.cx) / P.f, (v - P.cy) / P.f, 1]), n = Math.hypot(...d);
  return [...C, ...d.map((e) => e / n)];
}
export const sample = (P, board, end) => [...board, ...ray(P, ...end)].map((v) => +v.toFixed(5));

/** Vektor šipky (hrot → konec letky) nejmenšími čtverci; málo vzorků drží u obvyklé šipky. */
export function fitDart(list, prior = BASE, sd = [0.12, 0.12, 0.08], noise = 0.05) {
  let a = prior.slice(0, 3); if (!list.length) return prior.slice();
  const off = (s, v) => { const q = [s[0] + v[0] - s[2], s[1] + v[1] - s[3], v[2] - s[4]], d = s.slice(5), t = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; return q.map((e, i) => e - t * d[i]); }; // kolmá vzdálenost od paprsku
  for (let it = 0; it < 6; it++) {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
    for (let i = 0; i < 3; i++) { const w = 1 / sd[i] ** 2; A[i][i] += w; b[i] += w * prior[i]; }
    for (const s of list) {
      const w = 1 / noise ** 2 / (1 + (Math.hypot(...off(s, a)) / 0.12) ** 2), d = s.slice(5), c = [s[2] - s[0], s[3] - s[1], s[4]], cd = c[0] * d[0] + c[1] * d[1] + c[2] * d[2];
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += w * ((i === j ? 1 : 0) - d[i] * d[j]); b[i] += w * (c[i] - cd * d[i]); }
    }
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]), D = det(A);
    a = [0, 1, 2].map((k) => det(A.map((r, i) => r.map((v, j) => (j === k ? b[i] : v)))) / D);
  }
  const r = list.map((s) => Math.hypot(...off(s, a))).sort((x, y) => x - y), med = r[r.length >> 1] || 0;
  // rozptyl: poctivý odhad z naučených hodů, s málo vzorky blízko obvyklého
  return [...a, Math.max(0.045, Math.sqrt((4 * prior[3] ** 2 + r.length * (med * 1.2) ** 2) / (4 + r.length)))];
}

/** Model pro hráče: vlastní hody, opřené o společné. store = { '*': [...], id: [...] } */
export function dartFor(store, who) {
  const all = Object.values(store || {}).flat(), base = fitDart(all.slice(-60)), own = who != null && store?.[who];
  return own?.length > 2 ? fitDart(own.slice(-40), base, [0.05, 0.05, 0.04]) : base;
}
/** Přidá vzorek; nejstarší vypadávají. */
export function remember(store, who, s, cap = 60) { const l = (store[who] ||= []); l.push(s); if (l.length > cap) l.shift(); return store; }
export function forget(store, s) { const k = JSON.stringify(s); for (const l of Object.values(store)) { const i = l.findIndex((e) => JSON.stringify(e) === k); if (i >= 0) l.splice(i, 1); } }

/* ---------- posun čtení na konkrétním terči ---------- */
// Když mřížka nesedí úplně přesně nebo hroty mizí hloub v terči, čte kamera všechno o kousek vedle stejným směrem.
// Z oprav se dá ten směr i velikost spočítat: hledá se posun, po kterém všechny známé šipky padnou do svých polí.
const cells = [-1.2, -0.4, 0.4, 1.2];
/** Jak dobře sedí šipka přečtená v (x, y) na pole n × m, když je čtení nepřesné o sd. */
function fits(x, y, n, m, rad, sd) { let p = 0; for (const u of cells) for (const v of cells) { const d = hitAt(x + u * sd, y + v * sd, rad); if (d.n === n && d.m === m) p++; } return p / 16; }
/**
 * list = [[x, y, n, m, jistá]], x a y bez posunu; jistá = hráč ji sám opravil nebo potvrdil. Vrací [dx, dy] v poloměrech terče.
 * Dokud opravy nemluví jasně jedním směrem, zůstane [0, 0].
 */
export function fitShift(list, rad, { sd = 0.022, reach = 0.02, need = 3.5 } = {}) {
  if (list.length < 6) return [0, 0]; const l = list.slice(-90);
  const score = (dx, dy) => l.reduce((a, [x, y, n, m, sure]) => a + (sure ? 1 : 0.6) * Math.log(0.06 + 0.94 * fits(x + dx, y + dy, n, m, rad, sd)), -(dx * dx + dy * dy) / (2 * reach * reach));
  const zero = score(0, 0); let best = [0, 0], top = zero;
  for (const step of [0.018, 0.007, 0.0025]) { const [a, b] = best; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const s = score(a + i * step, b + j * step); if (s > top) { top = s; best = [a + i * step, b + j * step]; } } }
  return top - zero > need ? best.map((v) => +v.toFixed(4)) : [0, 0];
}

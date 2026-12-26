// Sledování terče: z ustálených snímků pozná novou šipku, ruku, vyndání šipek i pohnutý telefon.
// Nezná pravidla hry – jen hlásí, co se na terči stalo.
import { align, average, compare, likely, makeView } from './detect.js';
import { cropH, jacobian, project } from './homography.js';
import { sample } from './learn.js';
import { hitAt } from './board.js';

/** Pohled pro celý obraz; hlavní kamery telefonů mají ohnisko kolem 0,8 šířky videa. */
export const fullView = (H, rad, mm, W, Hh) => makeView(H, rad, mm, W, Hh, W / 2, Hh / 2, 0.8 * Math.max(W, Hh));

/** Výřez obrazu kolem terče včetně okraje, kam padají hody mimo, a trčících šipek; zmenšený na pracovní měřítko. */
export function roiFor(H, rad, mm, W, Hh, { pxmm = 1.8, max = 1040 } = {}) {
  const v = fullView(H, rad, mm, W, Hh);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let a = 0; a < 6.28; a += 0.2) for (const [r, z] of [[1.3, 0], [1.08, 0.85]]) {
    const [x, y] = project(v.P, Math.cos(a) * r, Math.sin(a) * r, z);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  x0 = Math.max(0, Math.floor(x0 - 6)); y0 = Math.max(0, Math.floor(y0 - 6)); x1 = Math.min(W, Math.ceil(x1 + 6)); y1 = Math.min(Hh, Math.ceil(y1 + 6));
  const w = x1 - x0, h = y1 - y0, k = Math.min(1, pxmm / v.pxmm, max / Math.max(w, h));
  const out = { x: x0, y: y0, w, h, ow: Math.round(w * k), oh: Math.round(h * k), tilt: v.tilt, pxmm: v.pxmm };
  const sx = out.ow / w, sy = out.oh / h;
  out.H = cropH(H, x0, y0, sx, sy); out.cx = ((W - 1) / 2 + 0.5 - x0) * sx - 0.5; out.cy = ((Hh - 1) / 2 + 0.5 - y0) * sy - 0.5; out.f = 0.8 * Math.max(W, Hh) * sx;
  return out;
}

/** Jistota zásahu: chyba po ose šipky je větší než napříč. Započítá i další možné osy. */
export function alternatives(view, o) {
  const one = (o) => {
    const s = o.s, J = jacobian(view.inv, o.tip[0], o.tip[1]), [dx, dy] = o.axis;
    const ux = J[0] * dx + J[1] * dy, uy = J[2] * dx + J[3] * dy, ul = Math.hypot(ux, uy), nl = Math.hypot(-J[0] * dy + J[1] * dx, -J[2] * dy + J[3] * dx);
    const along = Math.max(1.3, Math.min(12, (o.sd ?? 3) * 1.1)) * s, across = 0.8 * s;
    return likely(o.board[0], o.board[1], view.rad, along * ul, across * nl, Math.atan2(uy, ux));
  };
  const sum = new Map();
  for (const h of [o, ...(o.rivals || [])]) for (const a of one(h)) { const k = `${a.d.n},${a.d.m}`, e = sum.get(k); if (e) e.p += a.p * (h.w ?? 1); else sum.set(k, { d: a.d, p: a.p * (h.w ?? 1) }); }
  return [...sum.values()].sort((a, b) => b.p - a.p).slice(0, 4);
}

/**
 * „Mimo“ se ohlásí jako hotová věc, jen když obě sítě vidí hrot jasně za okrajem bodovaného pole. Jinak se aplikace
 * zeptá: těsně za okrajem nabídne nejbližší pole, dál nebo při shodě obou sítí je první možností mimo.
 */
const MISS = { n: 0, m: 0 };
export function doubtMiss(e, rad) {
  const why = e.why || {}, far = Math.hypot(...e.board), miss0 = e.alt.find((a) => !a.d.n)?.p || 0, clear = why.agree === undefined ? why.beside && why.sure > 0.9 : why.agree > 0.5 && why.none < 0.2 && why.sure > 0.9;
  // v terči hrot nikdo nevidí a změna na šipku v terči nesedí: trčí vedle, jen přes terč přečnívá
  const lost = why.agree < 0.1 && (why.none > 0.5 || why.score < -3);
  if (lost && why.agree < 0.003) { const d = e.alt.find((a) => a.d.n)?.d, p = 0.8; return { ...e, hit: MISS, p, stray: true, alt: [{ d: MISS, p }, ...(d ? [{ d, p: 0.2 }] : [])] }; }
  if (e.hit.n) return lost && e.p > 0.8 ? { ...e, p: 0.8 } : e; // aspoň trochu ji tam vidí: nejspíš zakrytá starší šipkou, jen se zeptat
  if (clear && far > 1.035 && miss0 > 0.9) return { ...e, p: 0.96, alt: [{ d: MISS, p: 0.96 }] };
  const [x, y] = e.board, r = Math.hypot(x, y) || 1, near = hitAt((x / r) * 0.97, (y / r) * 0.97, rad), seen = e.alt.find((a) => a.d.n), inside = seen && seen.p > 0.12 ? seen.d : near;
  const out = r > 1.07 || (clear && miss0 > 0.6), first = out ? MISS : inside, second = out ? inside : MISS, p = Math.min(0.6, Math.max(0.4, e.p));
  return { ...e, hit: first, p, alt: [{ d: first, p }, { d: second, p: 1 - p }], cands: [...(e.cands || []), { d: inside, w: 0, s: e.cands?.[0]?.s }] };
}

export class Tracker {
  constructor(net = null) { this.net = net; this.view = null; this.empty = null; this.ref = null; this.n = 0; this.known = []; this.dart = null; this.eye = null; }
  /** Naučená délka a sklon šipek hráče, který je na řadě (viz learn.js). */
  teach(d) { this.dart = d; if (this.view) this.view.dart = d; }
  /** Stálý posun čtení na tomhle terči, naučený z oprav (viz fitShift v learn.js). */
  shift(s) { this.move = s && (s[0] || s[1]) ? s : null; }
  setView(v) { this.view = makeView(v.H, v.rad, v.mm, v.w, v.h, v.cx, v.cy, v.f); this.view.dart = this.dart; this.home = this.empty = this.ref = null; this.n = 0; this.known = []; return this.view; }
  /** Aktuální stav terče se bere jako prázdný terč. */
  rebase(list) { const f = average(list, this.view.w, this.view.h); this.home = this.empty = this.ref = f; this.n = 0; this.known = []; }
  look(list) { return this.view ? this.see(average(list, this.view.w, this.view.h)) : { type: 'idle' }; }
  /** Všechny snímky se převádějí do polohy prvního (kalibrovaného), takže nevadí doostření ani pomalé sjíždění telefonu. */
  see(raw) {
    const v = this.view;
    if (!this.ref) { this.home = this.ref = this.empty = raw; this.n = 0; return { type: 'ready' }; }
    const cur = align(this.home ||= this.empty, raw, v); if (!cur) return { type: 'moved' };
    const o = compare(v, this.ref, cur, { aligned: true, net: this.net, eye: this.eye, known: this.known, empty: this.empty, gate: this.n ? (pts) => this.returned(pts, cur) : null });
    if (o.kind === 'none') { this.ref = cur; if (!this.n) this.empty = cur; if (this.n && this.known.length >= this.n && this.known.every((k) => k.beside && !this.there(k, cur))) return this.cleared(cur); return { type: 'none', shift: o.shift }; }
    if (o.kind === 'big' && o.moved === true) return { type: 'moved' };
    const mm2 = o.size || 0, wide = mm2 / Math.max(20, o.lenmm);
    const why = { score: o.score, none: o.none, agree: o.agree, sure: o.sure, dev: o.dev, cover: o.cover, beside: !!o.beside };
    if (o.kind === 'dart' && o.agree < 0.1 && o.sure < 0.25 && o.cover < 0.1) { this.ref = cur; if (!this.n) this.empty = cur; return { type: 'none', shift: o.shift, why }; } // zbytek po přeostření nebo po světle, šipku v něm nevidí žádná síť
    const arm = o.kind === 'dart' && o.score < -1.8 && o.pts.length > 2700 * v.pxmm ** 2; // velká změna, kterou žádná šipka nevysvětlí
    const odd = arm || o.kind === 'dart' && !(o.firm && mm2 < 12000) && (mm2 > 5200 || (wide > 34 && mm2 > 2600) || o.len < 0.3 || o.len > 2.4);
    // srovnání s prázdným terčem je drahé, dělá se jen když to nevypadá na novou šipku
    if (this.n && (o.kind !== 'dart' || odd)) {
      if (compare(v, this.empty, cur, { aligned: true, quick: true }).kind === 'none' && !this.known.some((k) => k.beside && this.there(k, cur))) return this.cleared(cur);
      if (o.kind === 'gone') { this.ref = cur; this.n = Math.max(1, this.n - 1); this.pulled(o.pts); return { type: 'out' }; }
    }
    if (o.kind === 'big' || odd) { this.last = cur; return { type: 'hand', odd, big: arm || o.kind === 'big', why: { ...why, size: mm2, wide, len: o.len } }; }
    for (const c of [o, ...(o.rivals || [])]) { c.base = c.board; if (this.move) c.board = [c.board[0] + this.move[0], c.board[1] + this.move[1]]; }
    const alt = alternatives(v, o); this.ref = cur; this.n++; this.known.push({ tip: o.tip, end: o.end, axis: o.axis, beside: !!o.beside || Math.hypot(...o.board) > 1.02 });
    return doubtMiss({ type: 'dart', hit: alt[0].d, raw: o.hit, p: alt[0].p, alt, board: o.board, base: o.base, tip: o.tip, end: o.end, len: o.len, sd: o.sd, why,
      cands: [o, ...(o.rivals || [])].map((c) => ({ d: hitAt(c.board[0], c.board[1], v.rad), w: +(c.w ?? 1).toFixed(3), s: sample(v.P, c.base, c.end) })) }, v.rad);
  }
  cleared(cur) { const n = this.n; this.ref = this.empty = cur; this.n = 0; this.known = []; return { type: 'empty', n }; }
  /** Je šipka zapíchnutá vedle terče pořád na svém místě? Změna na terči to neprozradí. */
  there(k, cur) {
    const { w, h } = this.view, E = this.empty.c, C = cur.c, g = this.gain(cur, this.empty); let n = 0, on = 0;
    for (let t = 0.12; t < 1; t += 0.02) { const x = Math.round(k.tip[0] + (k.end[0] - k.tip[0]) * t), y = Math.round(k.tip[1] + (k.end[1] - k.tip[1]) * t); if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue; const i = y * w + x; let d = 0; for (let q = 0; q < 3; q++) d = Math.max(d, Math.abs(C[q][i] - E[q][i] * g[q])); n++; if (d > 16) on++; }
    return n > 4 && on > 0.4 * n;
  }
  gain(a, b) { const n = this.view.w * this.view.h; return [0, 1, 2].map((k) => { let s = 0, t = 0; for (let i = 5; i < n; i += 211) { s += a.c[k][i]; t += b.c[k][i]; } return t ? s / t : 1; }); }
  /** Vyndaná šipka přestane platit za starší šipku v terči. */
  pulled(pts) {
    const near = (k) => { const ex = k.end[0] - k.tip[0], ey = k.end[1] - k.tip[1], L = ex * ex + ey * ey || 1; let n = 0; for (const [x, y] of pts) { const t = Math.max(0, Math.min(1, ((x - k.tip[0]) * ex + (y - k.tip[1]) * ey) / L)); if (Math.hypot(x - k.tip[0] - t * ex, y - k.tip[1] - t * ey) < 8 * this.view.pxmm) n++; } return n; };
    let best = -1, top = 0; this.known.forEach((k, i) => { const n = near(k); if (n > top) { top = n; best = i; } }); if (best >= 0) this.known.splice(best, 1);
  }
  /** Změna, kterou nešlo přečíst, ale už se nehýbe: bere se jako šipka, aby se další šipka četla sama za sebe. */
  accept() { if (this.last) { this.ref = this.last; this.last = null; this.n++; } }
  /** Vypadají změněná místa zase jako prázdný terč? Pak někdo šipku vyndal. */
  returned(pts, cur) {
    const E = this.empty.c, R = this.ref.c, C = cur.c, g = this.gain(cur, this.empty);
    let back = 0; for (const [x, y] of pts) { const i = y * this.view.w + x; let d = 0, e = 0; for (let k = 0; k < 3; k++) { d = Math.max(d, Math.abs(C[k][i] - R[k][i])); e = Math.max(e, Math.abs(C[k][i] - E[k][i] * g[k])); } if (e < 0.45 * d) back++; }
    return back > 0.55 * pts.length;
  }
}

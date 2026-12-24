// Sledování terče: z ustálených snímků pozná novou šipku, ruku, vyndání šipek i pohnutý telefon.
// Nezná pravidla hry – jen hlásí, co se na terči stalo.
import { average, compare, likely, makeView } from './detect.js';
import { jacobian, project } from './homography.js';

/** Pohled pro celý obraz; hlavní kamery telefonů mají ohnisko kolem 0,8 šířky videa. */
export const fullView = (H, rad, mm, W, Hh) => makeView(H, rad, mm, W, Hh, W / 2, Hh / 2, 0.8 * Math.max(W, Hh));

/** Výřez obrazu kolem terče včetně trčících šipek a zmenšení na pracovní měřítko. */
export function roiFor(H, rad, mm, W, Hh, { pxmm = 1.8, max = 1040 } = {}) {
  const v = fullView(H, rad, mm, W, Hh);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let a = 0; a < 6.28; a += 0.2) for (const z of [0, 0.85]) {
    const [x, y] = project(v.P, Math.cos(a) * 1.08, Math.sin(a) * 1.08, z);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  x0 = Math.max(0, Math.floor(x0 - 6)); y0 = Math.max(0, Math.floor(y0 - 6)); x1 = Math.min(W, Math.ceil(x1 + 6)); y1 = Math.min(Hh, Math.ceil(y1 + 6));
  const w = x1 - x0, h = y1 - y0, k = Math.min(1, pxmm / v.pxmm, max / Math.max(w, h));
  const out = { x: x0, y: y0, w, h, ow: Math.round(w * k), oh: Math.round(h * k), tilt: v.tilt, pxmm: v.pxmm };
  // homografie do výřezu: posun a změna měřítka (střed pixelu = celé číslo)
  const sx = out.ow / w, sy = out.oh / h, A = [sx, 0, (0.5 - x0) * sx - 0.5, 0, sy, (0.5 - y0) * sy - 0.5, 0, 0, 1];
  const M = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M.push(A[i * 3] * H[j] + A[i * 3 + 1] * H[3 + j] + A[i * 3 + 2] * H[6 + j]);
  out.H = M; out.cx = ((W - 1) / 2 + 0.5 - x0) * sx - 0.5; out.cy = ((Hh - 1) / 2 + 0.5 - y0) * sy - 0.5; out.f = 0.8 * Math.max(W, Hh) * sx;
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

export class Tracker {
  constructor(net = null) { this.net = net; this.view = null; this.empty = null; this.ref = null; this.n = 0; }
  setView(v) { this.view = makeView(v.H, v.rad, v.mm, v.w, v.h, v.cx, v.cy, v.f); this.empty = this.ref = null; this.n = 0; return this.view; }
  /** Aktuální stav terče se bere jako prázdný terč. */
  rebase(list) { const f = average(list, this.view.w, this.view.h); this.empty = this.ref = f; this.n = 0; }
  look(list) {
    const v = this.view; if (!v) return { type: 'idle' };
    const cur = average(list, v.w, v.h);
    if (!this.ref) { this.ref = this.empty = cur; this.n = 0; return { type: 'ready' }; }
    const o = compare(v, this.ref, cur, { net: this.net, gate: this.n ? (pts) => this.returned(pts, cur) : null });
    if (o.kind === 'none') { this.ref = cur; if (!this.n) this.empty = cur; return { type: 'none', shift: o.shift }; }
    if (o.kind === 'big' && o.moved === true) return { type: 'moved' };
    const mm2 = (o.pts?.length || 0) / (v.pxmm * v.pxmm), wide = mm2 / Math.max(20, o.lenmm);
    const odd = o.kind === 'dart' && (mm2 > 5200 || (wide > 34 && mm2 > 2600) || o.len < 0.3 || o.len > 2.4);
    // srovnání s prázdným terčem je drahé, dělá se jen když to nevypadá na novou šipku
    if (this.n && (o.kind !== 'dart' || odd)) {
      if (compare(v, this.empty, cur, { quick: true }).kind === 'none') { this.ref = this.empty = cur; const n = this.n; this.n = 0; return { type: 'empty', n }; }
      if (o.kind === 'gone') { this.ref = cur; this.n = Math.max(1, this.n - 1); return { type: 'out' }; }
    }
    if (o.kind === 'big' || odd) return { type: 'hand', odd };
    const alt = alternatives(v, o); this.ref = cur; this.n++;
    return { type: 'dart', hit: alt[0].d, raw: o.hit, p: alt[0].p, alt, board: o.board, tip: o.tip, end: o.end, len: o.len, sd: o.sd };
  }
  /** Vypadají změněná místa zase jako prázdný terč? Pak někdo šipku vyndal. */
  returned(pts, cur) {
    const E = this.empty.c, R = this.ref.c, C = cur.c, n = this.view.w * this.view.h, g = [0, 1, 2].map((k) => { let a = 0, b = 0; for (let i = 5; i < n; i += 211) { a += C[k][i]; b += E[k][i]; } return b ? a / b : 1; });
    let back = 0; for (const [x, y] of pts) { const i = y * this.view.w + x; let d = 0, e = 0; for (let k = 0; k < 3; k++) { d = Math.max(d, Math.abs(C[k][i] - R[k][i])); e = Math.max(e, Math.abs(C[k][i] - E[k][i] * g[k])); } if (e < 0.45 * d) back++; }
    return back > 0.55 * pts.length;
  }
}

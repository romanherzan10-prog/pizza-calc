// Šipka, která v terči nezůstala: odrazí se nebo spadne. Po dopadu není na terči co číst, tak se hledá samotný pád.
// Pracuje v malém šedém obraze při plné rychlosti kamery. Pád prozradí fyzika: malá věc, která rychle zrychluje dolů.
// Ruka, stín, displej ani blikající světlo takhle nepadají.
import { apply, cropH, inverse, jacobian } from './homography.js';

/** Okolí terče, kde se hlídá pád, zmenšené na malý obraz. H = terč → video, W × Hh = rozměr videa. */
export function airFor(H, W, Hh, size = 170) {
  let x0 = W, y0 = Hh, x1 = 0, y1 = 0; for (let a = 0; a < 6.28; a += 0.2) { const [x, y] = apply(H, Math.cos(a) * 1.45, Math.sin(a) * 1.45 - 0.25); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(Hh, Math.ceil(y1));
  const w = x1 - x0, h = y1 - y0, k = size / Math.max(w, h), ow = Math.round(w * k), oh = Math.round(h * k); return { x: x0, y: y0, w, h, ow, oh, H: cropH(H, x0, y0, ow / w, oh / h) };
}

export class Flight {
  /** w × h = rozměr malého obrazu, H = terč → malý obraz, mm = poloměr terče. Směr dolů i měřítko se berou z terče, takže telefon může stát nakřivo. */
  constructor(w, h, H, mm) {
    this.w = w; this.h = h; const inv = inverse(H), J = jacobian(H, 0, 0); this.at = (x, y) => { const [u, v] = apply(inv, x, y); return [u * mm, -v * mm]; }; // milimetry, y roste dolů
    this.mm = mm / Math.sqrt(Math.abs(J[0] * J[3] - J[1] * J[2])); this.bg = null; this.trail = []; this.busy = -9; this.lab = new Int32Array(w * h); this.st = new Int32Array(w * h); this.act = new Float32Array(w * h); this.now = new Uint8Array(w * h);
  }
  /** Současný obraz je klidové pozadí (po každém přečtení terče). */
  settle(g) { this.bg = Float32Array.from(g); this.trail = []; this.edges(); }
  /** Na hranách kresby stačí nepatrný pohyb obrazu a jas skočí, tam se proto čeká větší změna. */
  edges() { const { w, h, bg } = this, o = (this.tol ||= new Float32Array(w * h)); for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) { let m = 0; if (x) m = Math.max(m, Math.abs(bg[i] - bg[i - 1])); if (x < w - 1) m = Math.max(m, Math.abs(bg[i] - bg[i + 1])); if (y) m = Math.max(m, Math.abs(bg[i] - bg[i - w])); if (y < h - 1) m = Math.max(m, Math.abs(bg[i] - bg[i + w])); o[i] = 9 + 0.04 * bg[i] + 0.4 * m; } }
  /** t v sekundách, g = Float32Array jasu. Vrátí popis pádu, jakmile skončí, jinak null. */
  push(t, g) {
    if (!this.bg) { this.settle(g); return null; }
    const { w, h, bg, mm } = this, n = w * h, blobs = this.blobs(g), area = blobs.reduce((a, b) => a + b.n, 0) * mm * mm;
    if (area < 14000) this.wide = 0; else { this.wide ||= t; if (area > 42000 || t - this.wide > 0.28) this.busy = t; } // ruka nebo postava; šipka se stínem je takhle velká jen na chvilku
    const small = blobs.filter((b) => b.n * mm * mm < 5200);
    // napojení na rozdělané stopy: další poloha musí ležet kousek dál, ne na stejném místě
    const next = [];
    for (const b of small) {
      let best = null, top = 1e9;
      for (const s of this.trail) { const p = s.at(-1), dt = t - p.t; if (dt <= 0 || dt > 0.12) continue; const q = s.at(-2), vx = q ? (p.x - q.x) / (p.t - q.t) : 0, vy = q ? (p.y - q.y) / (p.t - q.t) + 9810 * dt : 0, d = Math.hypot(b.x - p.x - vx * dt, b.y - p.y - vy * dt), lim = q ? 90 : 220; if (d < lim && d < top) { top = d; best = s; } }
      const e = { t, x: b.x, y: b.y, n: b.n, px: b.px }; next.push(best ? [...best, e] : [e]);
    }
    const old = this.trail; this.trail = next.concat(old.filter((s) => t - s.at(-1).t < 0.12 && !next.some((q) => q.includes(s.at(-1))))).slice(0, 24).map((s) => s.slice(-24));
    if (!small.length && !blobs.length) for (let i = 0; i < n; i++) bg[i] += (g[i] - bg[i]) * 0.06; // pomalé změny světla
    let hit = null; for (const s of old) if (!this.trail.some((q) => q.includes(s.at(-1)))) { const f = this.fall(s); if (f && (!hit || f.points > hit.points)) hit = f; }
    return hit && t - this.busy > 0.7 ? { ...hit, t } : null;
  }
  /** Kde pod daným místem končí obraz, v milimetrech terče. */
  floor({ px }) { return this.at(px, this.h - 1)[1]; }
  /** Je stopa volný pád? Zrychlení dolů kolem 9,8 m/s² (hloubka není známá, proto volnější meze). */
  fall(s) {
    if (s.length < 4) return null;
    let best = null;
    for (let a = 0; a + 4 <= s.length; a++) {
      const q = s.slice(a), t0 = q[0].t, T = q.map((e) => e.t - t0), Y = q.map((e) => e.y), X = q.map((e) => e.x), m = q.length;
      const S = [0, 0, 0, 0, 0], B = [0, 0, 0]; T.forEach((u, i) => { for (let k = 0; k < 5; k++) S[k] += u ** k; for (let k = 0; k < 3; k++) B[k] += Y[i] * u ** k; });
      const D = S[0] * (S[2] * S[4] - S[3] ** 2) - S[1] * (S[1] * S[4] - S[2] * S[3]) + S[2] * (S[1] * S[3] - S[2] ** 2); if (Math.abs(D) < 1e-12) continue;
      const c = (S[0] * (S[2] * B[2] - S[3] * B[1]) - S[1] * (S[1] * B[2] - S[2] * B[1]) + B[0] * (S[1] * S[3] - S[2] ** 2)) / D, b = (S[0] * (B[1] * S[4] - S[3] * B[2]) - B[0] * (S[1] * S[4] - S[2] * S[3]) + S[2] * (S[1] * B[2] - S[2] * B[1])) / D, y0 = (B[0] - b * S[1] - c * S[2]) / S[0];
      const err = Math.sqrt(T.reduce((e, u, i) => e + (Y[i] - y0 - b * u - c * u * u) ** 2, 0) / m), down = Y[m - 1] - Math.min(...Y), dt = T[m - 1], v = b + 2 * c * dt, side = Math.abs(X[m - 1] - X[0]);
      if (Y[m - 1] + 0.13 * v < this.floor(s.at(-1))) continue; // spadlá šipka zmizí spodním okrajem, neztratí se uprostřed obrazu
      const steps = Y.slice(1).map((y, i) => (y - Y[i]) / ((T[i + 1] - T[i]) * 30)), apex = Y.indexOf(Math.min(...Y)); if (steps.filter((u) => u > 13).length < 3 || steps.slice(apex).some((u) => u < -9)) continue;
      const g = 2 * c; if (dt > 0.09 && dt < 0.9 && down > 90 && v > 900 && g > 3500 && g < (m > 4 ? 32000 : 23000) && err < 22 && side < 1.6 * down + 60 && (!best || m > best.points)) best = { points: m, g: Math.round(g), v: Math.round(v), down: Math.round(down), err: +err.toFixed(1), path: q.map((e) => [Math.round(e.x), Math.round(e.y)]) };
    }
    return best;
  }
  /** Souvislé skvrny, které se liší od pozadí. */
  blobs(g) {
    const { w, h, bg, lab, st, tol } = this, n = w * h, out = []; let a = 0, b = 0; for (let i = 0; i < n; i += 7) { a += g[i]; b += bg[i]; } const k = b ? Math.min(1.25, Math.max(0.8, a / b)) : 1;
    lab.fill(0); const { act, now } = this; for (let i = 0; i < n; i++) { const d = Math.abs(g[i] - bg[i] * k) > tol[i] ? 1 : 0; act[i] += (d - act[i]) * 0.007; now[i] = d && act[i] < 0.055 ? 1 : 0; } // co bliká pořád (displej, ruka u terče), to nepadá
    const on = (i) => now[i];
    for (let s = 0; s < n; s++) {
      if (lab[s] || !on(s)) continue; let top = 0, m = 0, X = 0, Y = 0; st[top++] = s; lab[s] = 1;
      while (top) { const i = st[--top], x = i % w, y = (i / w) | 0; m++; X += x; Y += y; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const c = x + u, d = y + v; if (c < 0 || d < 0 || c >= w || d >= h) continue; const j = d * w + c; if (!lab[j] && on(j)) { lab[j] = 1; st[top++] = j; } } }
      if (m >= 3) { const [x, y] = this.at(X / m, Y / m); out.push({ x, y, n: m, px: X / m }); }
    }
    return out;
  }
}

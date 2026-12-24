// Detekce šipky porovnáním dvou ustálených snímků.
// Vstupem jsou průměry několika snímků (3 kanály Float32), výstupem hrot v obraze i na terči.
import { hitAt, likely } from './board.js';
import { apply, inverse, jacobian, pose, project } from './homography.js';
import { locate, mirror, strip } from './tipnet.js';

export const frameOf = (w, h) => ({ w, h, c: [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)] });

/** Průměr několika RGBA snímků s lehkým vyhlazením 3×3 (potlačí šum snímače). */
export function average(list, w, h) {
  const f = frameOf(w, h), n = w * h, k = 1 / list.length;
  for (const d of list) for (let i = 0, j = 0; i < n; i++, j += 4) { f.c[0][i] += d[j] * k; f.c[1][i] += d[j + 1] * k; f.c[2][i] += d[j + 2] * k; }
  const t = new Float32Array(n);
  for (const c of f.c) {
    for (let y = 0; y < h; y++) { const o = y * w; t[o] = c[o]; t[o + w - 1] = c[o + w - 1]; for (let x = 1; x < w - 1; x++) t[o + x] = 0.25 * (c[o + x - 1] + c[o + x + 1]) + 0.5 * c[o + x]; }
    for (let y = 0; y < h; y++) { const o = y * w, a = y ? -w : 0, b = y < h - 1 ? w : 0; for (let x = 0; x < w; x++) c[o + x] = 0.25 * (t[o + x + a] + t[o + x + b]) + 0.5 * t[o + x]; }
  }
  return f;
}

/** Drobný posun obrazu (otřes telefonu) – nejmenší čtverce na gradientu jasu. Vrací [dx, dy]: cur(x+d) ≈ ref(x). */
export function shiftBetween(ref, cur, mask) {
  const { w, h } = ref, R = ref.c[1], C = cur.c[1];
  let dx = 0, dy = 0;
  for (let it = 0; it < 5; it++) {
    let a = 0, b = 0, c = 0, e = 0, f = 0, g0 = 0, n0 = 0;
    const ix = Math.floor(dx), iy = Math.floor(dy), fx = dx - ix, fy = dy - iy, x0 = Math.max(2, 2 - ix), x1 = Math.min(w - 3, w - 3 - ix), y0 = Math.max(2, 2 - iy), y1 = Math.min(h - 3, h - 3 - iy);
    const at = (i) => (C[i] * (1 - fx) + C[i + 1] * fx) * (1 - fy) + (C[i + w] * (1 - fx) + C[i + w + 1] * fx) * fy;
    for (let y = y0; y < y1; y += 5) for (let x = x0; x < x1; x += 5) { const i = y * w + x; if (mask && !mask[i]) continue; g0 += at(i + iy * w + ix); n0 += R[i]; }
    const gain = n0 ? g0 / n0 : 1, lim = it < 2 ? 40 : 14;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const i = y * w + x; if (mask && !mask[i]) continue;
      const gx = (R[i + 1] - R[i - 1]) * 0.5, gy = (R[i + w] - R[i - w]) * 0.5;
      if (gx * gx + gy * gy < 9) continue;
      const d = at(i + iy * w + ix) / gain - R[i];
      if (Math.abs(d) > lim) continue;
      a += gx * gx; b += gx * gy; c += gy * gy; e += gx * d; f += gy * d;
    }
    const det = a * c - b * b; if (det < 1) break;
    const ux = (c * e - b * f) / det, uy = (a * f - b * e) / det;
    dx -= ux; dy -= uy;
    if (Math.abs(dx) > 25 || Math.abs(dy) > 25) return null;
    if (Math.abs(ux) + Math.abs(uy) < 0.01) break;
  }
  return [dx, dy];
}
export function translate(f, dx, dy) {
  const { w, h } = f, o = frameOf(w, h), ix = Math.floor(dx), iy = Math.floor(dy), fx = dx - ix, fy = dy - iy;
  for (let k = 0; k < 3; k++) { const s = f.c[k], d = o.c[k];
    for (let y = 0; y < h; y++) { const y0 = Math.min(h - 1, Math.max(0, y + iy)) * w, y1 = Math.min(h - 1, Math.max(0, y + iy + 1)) * w;
      for (let x = 0; x < w; x++) { const x0 = Math.min(w - 1, Math.max(0, x + ix)), x1 = Math.min(w - 1, Math.max(0, x + ix + 1));
        d[y * w + x] = (s[y0 + x0] * (1 - fx) + s[y0 + x1] * fx) * (1 - fy) + (s[y1 + x0] * (1 - fx) + s[y1 + x1] * fx) * fy; } } }
  return o;
}

const median = (a) => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };

/** Vyrovná místní světlo (stín hráče, automatická expozice): cur ← cur / zisk, zisk po buňkách. */
export function equalize(ref, cur) {
  const { w, h } = ref, S = 40, gw = Math.ceil(w / S), gh = Math.ceil(h / S), out = frameOf(w, h);
  for (let k = 0; k < 3; k++) {
    const R = ref.c[k], C = cur.c[k], g = new Float32Array(gw * gh);
    const all = [];
    for (let i = 7; i < w * h; i += 97) if (R[i] > 18 && C[i] > 6) all.push(C[i] / R[i]);
    const G = median(all) || 1;
    for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
      const v = [];
      for (let y = Math.max(0, (cy - 1) * S); y < Math.min(h, (cy + 2) * S); y += 7) for (let x = Math.max(0, (cx - 1) * S); x < Math.min(w, (cx + 2) * S); x += 7) { const i = y * w + x; if (R[i] > 18) v.push(C[i] / R[i]); }
      const m = v.length > 25 ? median(v) : G;
      g[cy * gw + cx] = Math.min(G * 1.35, Math.max(G * 0.7, m));
    }
    for (let y = 0; y < h; y++) {
      const v = Math.min(gh - 1, Math.max(0, y / S - 0.5)), y0 = v | 0, y1 = Math.min(gh - 1, y0 + 1), fy = v - y0;
      for (let x = 0; x < w; x++) {
        const u = Math.min(gw - 1, Math.max(0, x / S - 0.5)), x0 = u | 0, x1 = Math.min(gw - 1, x0 + 1), fx = u - x0;
        const q = (g[y0 * gw + x0] * (1 - fx) + g[y0 * gw + x1] * fx) * (1 - fy) + (g[y1 * gw + x0] * (1 - fx) + g[y1 * gw + x1] * fx) * fy;
        out.c[k][y * w + x] = C[y * w + x] / q;
      }
    }
  }
  return out;
}

function boxSum(a, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0; const q = y * w; for (let x = -r; x < w; x++) { if (x + r < w) s += a[q + x + r]; if (x - r - 1 >= 0) s -= a[q + x - r - 1]; if (x >= 0) t[q + x] = s; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y < h; y++) { if (y + r < h) s += t[(y + r) * w + x]; if (y - r - 1 >= 0) s -= t[(y - r - 1) * w + x]; if (y >= 0) o[y * w + x] = s; } }
  return o;
}

/** Mapa změny D (násobky šumu) a příznak „vypadá jako stín“. */
export function changeMap(ref, cur) {
  const { w, h } = ref, n = w * h, D = new Float32Array(n), sh = new Uint8Array(n);
  const rr = new Float32Array(n), cr = new Float32Array(n), cc = new Float32Array(n), raw = new Float32Array(n), up = new Float32Array(n);
  for (let k = 0; k < 3; k++) { const R = ref.c[k], C = cur.c[k];
    for (let i = 0; i < n; i++) { const a = R[i], b = C[i], d = Math.abs(a - b); rr[i] += a * a; cr[i] += a * b; cc[i] += b * b; if (d > raw[i]) raw[i] = d; if (b - a > up[i]) up[i] = b - a; } }
  const smp = []; for (let i = 3; i < n; i += 61) smp.push(raw[i]);
  const sigma = Math.max(0.7, median(smp) * 1.05);
  const R = ref.c[1], C = cur.c[1];
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
    const g = Math.max(Math.abs(R[i + 1] - R[i - 1]), Math.abs(R[i + w] - R[i - w]), Math.abs(C[i + 1] - C[i - 1]) * 0.3, Math.abs(C[i + w] - C[i - w]) * 0.3);
    D[i] = raw[i] / (sigma + 0.09 * g + 0.012 * R[i]);
  }
  const r = 2, N = 75, RR = boxSum(rr, w, h, r), CR = boxSum(cr, w, h, r), CC = boxSum(cc, w, h, r), UP = boxSum(up, w, h, 1);
  for (let i = 0; i < n; i++) {
    const q = CR[i] / (RR[i] + 1), e = Math.sqrt(Math.max(0, CC[i] - q * CR[i]) / N), lv = Math.sqrt(RR[i] / N);
    if (q >= 1 || UP[i] / 9 > 1.6 * sigma + 1) continue; // stín jen ztmavuje
    if (q > 0.24 && e < 1.5 * sigma + 0.055 * lv) sh[i] = 1;
    else if (lv < 80 && q > 0.12) sh[i] = 2; // na tmavém poli nelze stín a černou šipku odlišit
  }
  return { D, sh, sigma, raw };
}

function components(B, w, h) {
  const lab = new Int32Array(w * h), out = [], st = [];
  for (let s = 0; s < w * h; s++) {
    if (!B[s] || lab[s]) continue;
    const id = out.length + 1, px = []; lab[s] = id; st.push(s);
    while (st.length) {
      const i = st.pop(); px.push(i); const x = i % w, y = (i / w) | 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (B[j] && !lab[j]) { lab[j] = id; st.push(j); } }
    }
    out.push(px);
  }
  return out;
}

/** Přímka váženým PCA. */
function pca(pts) {
  let W = 0, mx = 0, my = 0; for (const [x, y, v] of pts) { W += v; mx += v * x; my += v * y; } mx /= W; my /= W;
  let a = 0, b = 0, c = 0; for (const [x, y, v] of pts) { a += v * (x - mx) ** 2; b += v * (x - mx) * (y - my); c += v * (y - my) ** 2; }
  const t = 0.5 * Math.atan2(2 * b, a - c), l = (a + c) / 2 + Math.hypot((a - c) / 2, b), s = (a + c) / 2 - Math.hypot((a - c) / 2, b);
  return { x: mx, y: my, dx: Math.cos(t), dy: Math.sin(t), ratio: Math.sqrt(l / Math.max(1e-6, s)), W };
}

/** Model kamery a terče pro jeden výřez obrazu. mm = poloměr double v mm. */
export function makeView(H, rad, mm, w, h, cx = w / 2, cy = h / 2, f = 1.5 * Math.max(w, h)) {
  const J = jacobian(H, 0, 0), P = pose(H, cx, cy, f);
  const tilt = (Math.acos(Math.min(1, Math.abs(P.R3[2]))) * 180) / Math.PI;
  return { H, inv: inverse(H), rad, mm, w, h, P, tilt, pxmm: Math.sqrt(Math.abs(J[0] * J[3] - J[1] * J[2])) / mm };
}
/** Měřítko px/mm v místě obrazu. */
export function localScale(v, x, y) { const [X, Y] = apply(v.inv, x, y), J = jacobian(v.H, X, Y); return Math.sqrt(Math.abs(J[0] * J[3] - J[1] * J[2])) / v.mm; }

/**
 * Porovná snímky. ref/cur z average(). net = síť pro nalezení hrotu, quick = jen je/není změna.
 * gate(pts) = levná kontrola před hledáním hrotu; když vrátí true, výsledek je 'gone'.
 * Výsledek: { kind: 'none' | 'dart' | 'big' | 'gone', ... }
 */
export function compare(view, ref, cur0, { net = null, quick = false, gate = null } = {}) {
  const { w, h } = view;
  const sh0 = shiftBetween(ref, cur0);
  if (!sh0) return { kind: 'big', area: 1, moved: true };
  const moved = Math.hypot(...sh0);
  const cur = equalize(ref, moved > 0.08 ? translate(cur0, ...sh0) : cur0);
  const { D, sh, sigma } = changeMap(ref, cur), s = view.pxmm;
  // silné, nestínové změny
  const n = w * h, B = new Uint8Array(n); let strong = 0;
  for (let i = 0; i < n; i++) if (D[i] > 4.2 && !sh[i]) { B[i] = 1; strong++; }
  const dens = boxSum(Float32Array.from(B), w, h, 1); // zahodí osamělé body
  for (let i = 0; i < n; i++) if (B[i] && dens[i] < 4) { B[i] = 0; strong--; }
  const area = strong / (s * s); // mm²
  const base = { shift: sh0, moved, sigma, area, D, sh, cur };
  if (area > 14000) return { kind: 'big', ...base };
  // spojení kousků šipky (černá na černé se trhá) – dilatace ~2,5 mm
  const r = Math.max(2, Math.round(2.4 * s)), dil = boxSum(Float32Array.from(B), w, h, r), E = new Uint8Array(n);
  for (let i = 0; i < n; i++) E[i] = dil[i] > 2 ? 1 : 0;
  const comps = components(E, w, h).map((px) => { const p = px.filter((i) => B[i]); let m = 0; for (const i of p) m += Math.min(D[i], 25); return { p, m }; }).sort((a, b) => b.m - a.m);
  const minPx = 55 * s * s;
  if (!comps.length || comps[0].p.length < minPx) return { kind: 'none', ...base };
  // připojí další kusy ležící na ose
  const toPts = (p) => p.map((i) => [i % w, (i / w) | 0, Math.min(D[i], 12)]);
  let pts = toPts(comps[0].p), ax = pca(pts);
  for (let round = 0; round < 2; round++) for (const c of comps.slice(1, 14)) {
    if (c.used || c.p.length < 9 * s * s) continue;
    const q = pca(toPts(c.p)), ex = q.x - ax.x, ey = q.y - ax.y, u = Math.abs(-ex * ax.dy + ey * ax.dx), t = Math.abs(ex * ax.dx + ey * ax.dy);
    if (ax.ratio > 1.8 ? u < 5 * s + 0.07 * t && t < 150 * s : Math.hypot(ex, ey) < 95 * s) { c.used = true; pts = pts.concat(toPts(c.p)); ax = pca(pts); }
  }
  if (pts.length < 110 * s * s) return { kind: 'none', ...base };
  if (quick) return { kind: 'dart', ...base, pts };
  if (gate?.(pts)) return { kind: 'gone', ...base, pts };
  // hledání osy bere všechny větší kusy, ne jen hlavní skupinu
  const M = new Uint8Array(n); for (const c of comps) if (c.p.length > 7 * s * s) for (const i of c.p) M[i] = 1;
  const fit = traceDart(view, ref, cur, D, sh, M, pts, net);
  return fit ? { kind: 'dart', ...base, ...fit, pts } : { kind: 'none', ...base };
}

/** Možné osy šipky: přímky přes tenké části změny (hrot, tělo, násadka). Letky se vyříznou. */
export function axes(view, D, M, max = 7) {
  const { w, h } = view, s = view.pxmm, n = w * h, r1 = Math.max(1, Math.round(1.3 * s)), k1 = (2 * r1 + 1) ** 2, r2 = Math.max(2, Math.round(4.6 * s)), k2 = (2 * r2 + 1) ** 2;
  const a = boxSum(Float32Array.from(M), w, h, r1), S = new Float32Array(n); for (let i = 0; i < n; i++) S[i] = a[i] > 0.42 * k1 ? 1 : 0;
  const c = boxSum(S, w, h, r2), C = new Float32Array(n); for (let i = 0; i < n; i++) C[i] = c[i] > 0.93 * k2 ? 1 : 0;
  const o = boxSum(C, w, h, r2 + 1), pts = [];
  for (let i = 0; i < n; i++) if (M[i] && !o[i]) pts.push([i % w, (i / w) | 0, Math.min(D[i], 10)]);
  if (pts.length < 20) return [];
  let cx = 0, cy = 0; for (const p of pts) { cx += p[0]; cy += p[1]; } cx /= pts.length; cy /= pts.length;
  const NA = 90, q = 1.6 * s, R = Math.hypot(w, h), NO = Math.ceil((2 * R) / q) + 2, H = new Float32Array(NA * NO), step = Math.max(1, Math.floor(pts.length / 5000));
  for (let t = 0; t < NA; t++) { const c1 = Math.cos((t * Math.PI) / NA), s1 = Math.sin((t * Math.PI) / NA); for (let i = 0; i < pts.length; i += step) { const p = pts[i], u = (-(p[0] - cx) * s1 + (p[1] - cy) * c1 + R) / q, j = u | 0, f = u - j; H[t * NO + j] += p[2] * (1 - f); H[t * NO + j + 1] += p[2] * f; } }
  const out = []; let top = 0;
  for (let g = 0; g < max; g++) {
    let b = 0, bi = -1; for (let i = 0; i < H.length; i++) if (H[i] > b) { b = H[i]; bi = i; }
    if (bi < 0 || b < 0.14 * top) break; if (!top) top = b;
    const t = (bi / NO) | 0, j = bi % NO, th = (t * Math.PI) / NA; let ax = { dx: Math.cos(th), dy: Math.sin(th) }; const off = j * q - R; ax.x = cx - ax.dy * off; ax.y = cy + ax.dx * off;
    for (let it = 0; it < 4; it++) { // zpřesnění na blízkých bodech
      const lim = [4.5, 3.6, 3, 3][it] * s; let W = 0, su = 0, st = 0, tt = 0, tu = 0; const l = [];
      for (const p of pts) { const ex = p[0] - ax.x, ey = p[1] - ax.y, u = -ex * ax.dy + ey * ax.dx; if (Math.abs(u) < lim) l.push([ex * ax.dx + ey * ax.dy, u, p[2]]); }
      if (l.length < 12) break;
      for (const [T, U, v] of l) { W += v; st += v * T; su += v * U; } st /= W; su /= W; for (const [T, U, v] of l) { tt += v * (T - st) ** 2; tu += v * (T - st) * (U - su); }
      const k = tt > 0 ? Math.max(-0.2, Math.min(0.2, tu / tt)) : 0, z = Math.hypot(1, k), X = ax.x + ax.dx * st - ax.dy * su, Y = ax.y + ax.dy * st + ax.dx * su;
      ax = { x: X, y: Y, dx: (ax.dx - k * ax.dy) / z, dy: (ax.dy + k * ax.dx) / z, m: W };
    }
    if (!out.some((e) => { const cr = Math.abs(e.dx * ax.dy - e.dy * ax.dx), u = Math.abs(-(e.x - ax.x) * ax.dy + (e.y - ax.y) * ax.dx); return cr < 0.035 && u < 2.5 * s; })) out.push(ax);
    for (let dt = -4; dt <= 4; dt++) { // potlačí okolí nalezené přímky
      const t2 = t + dt, wrap = t2 < 0 || t2 >= NA, T = ((t2 % NA) + NA) % NA, dir = (t2 * Math.PI) / NA, o2 = -(ax.x - cx) * Math.sin(dir) + (ax.y - cy) * Math.cos(dir), J = Math.round(((wrap ? -o2 : o2) + R) / q), z = 3 + Math.abs(dt) * 3;
      for (let d = -z; d <= z; d++) if (J + d >= 0 && J + d < NO) H[T * NO + J + d] = 0;
    }
  }
  return out;
}

/** Váhy výběru osy: jistota sítě, odklon od kolmice, vysvětlená změna, délka, letka na konci, příliš krátká, rozptyl. */
export const WEIGHTS = [1, -3, 3, 1.4, 0.6, -1, -0.7];

/** Vybere osu a konec hrotu. Rozhoduje síť, směr kolmice k terči a kolik změny šipka vysvětlí. */
function traceDart(view, ref, cur, D, sh, M, group, net) {
  const { w } = view, all = []; let mass = 0;
  for (let i = 0; i < M.length; i++) if (M[i]) { const v = Math.min(D[i], 12); all.push(i % w, (i / w) | 0, v); mass += v; }
  const cand = axes(view, D, M), g = pca(group); if (g.ratio > 2.2 || !cand.length) cand.push(g);
  const sdLen = Math.hypot(0.1, 0.2 / Math.sin(Math.max(0.2, view.tilt / 57.3)));
  const test = (ax, fine = false) => {
    let s = localScale(view, ax.x, ax.y);
    // rozsah změny podél osy: u těla úzký pás, u letky širší
    const T = 460, bins = new Float32Array(T); for (let i = 0; i < all.length; i += 3) { const ex = all[i] - ax.x, ey = all[i + 1] - ax.y, u = Math.abs(-ex * ax.dy + ey * ax.dx) / s, t = Math.round((ex * ax.dx + ey * ax.dy) / s) + 230; if (t >= 0 && t < T && u < 17) bins[t] += u < 4.5 ? all[i + 2] : all[i + 2] * 0.35; }
    const thr = 3 * s * s; let t = 230, end = -1; while (t < T && bins[t] < thr) t++; if (t >= T) { t = 230; while (t > 0 && bins[t] < thr) t--; }
    for (let gap = 0; t < T && gap < 34; t++) if (bins[t] > thr) { end = t; gap = 0; } else gap++;
    if (end < 0) return null; end = (end - 230) * s;
    const [qx, qy] = apply(view.inv, ax.x + ax.dx * end, ax.y + ax.dy * end), e0 = project(view.P, qx, qy, 0), e1 = project(view.P, qx, qy, 0.7), nominal = Math.max(45 * s, Math.hypot(e1[0] - e0[0], e1[1] - e0[1]));
    // hrubá kontrola směru: osa, která neodpovídá kolmici k terči, síť vůbec nepotřebuje
    { const X = ax.x + ax.dx * (end - nominal), Y = ax.y + ax.dy * (end - nominal), [a, b] = apply(view.inv, X, Y), N = project(view.P, a, b, 0.7); if (Math.hypot(ax.x + ax.dx * end - N[0], ax.y + ax.dy * end - N[1]) > 0.95 * 0.7 * view.mm * s) return null; }
    let r = null, k = s;
    if (net) { k = localScale(view, ax.x + ax.dx * (end - 0.9 * nominal), ax.y + ax.dy * (end - 0.9 * nominal)); const views = []; for (const u of fine ? [0, 0.9, -0.9] : [0]) { const x = strip(view, u ? { ...ax, x: ax.x - ax.dy * u * k, y: ax.y + ax.dx * u * k } : ax, end, k, nominal, ref, cur, D, sh); views.push(x); if (fine) views.push(mirror(x)); } r = locate(net, views, { len: nominal / k, sd: sdLen }); }
    else { let q = 230 + Math.round(end / s), gap = 0, lo = q; for (; q > 0 && gap < 12; q--) if (bins[q] > thr) { lo = q; gap = 0; } else gap++; r = { t: end / s - (lo - 230), p: 0.4, sd: 5 }; }
    s = k; const tip = end - r.t * s, X = ax.x + ax.dx * tip, Y = ax.y + ax.dy * tip, [px, py] = apply(view.inv, X, Y); if (Math.hypot(px, py) > 1.5) return null;
    // odchylka od kolmice (rad) a podíl vysvětlené změny
    const N = project(view.P, px, py, 0.72), ex = ax.x + ax.dx * end, ey = ax.y + ax.dy * end, dev = Math.hypot(ex - N[0], ey - N[1]) / (0.72 * view.mm * s);
    let got = 0, tail = 0; const L = (end - tip) / s;
    for (let i = 0; i < all.length; i += 3) {
      const fx = all[i] - ax.x, fy = all[i + 1] - ax.y, u = Math.abs(-fx * ax.dy + fy * ax.dx) / s, tt = (fx * ax.dx + fy * ax.dy - tip) / s;
      if (tt > -5 && tt < L + 6 && u < (tt > 0.5 * L ? 24 : 5.5)) got += all[i + 2];
      if (u > 5.5 && u < 24 && tt > -8 && tt < L + 8) tail += tt > 0.5 * L ? all[i + 2] : -all[i + 2]; // letka patří na konec, ne k hrotu
    }
    const lr = Math.log(Math.max(r.t, 4) / (nominal / s)), feat = [Math.log(r.p + 0.02), Math.min(1, dev) ** 2, got / mass, Math.min(2, lr * lr), tail / mass, r.t < 14 ? 1 : 0, Math.log(r.sd + 0.5)];
    const score = WEIGHTS.reduce((a, q, i) => a + q * feat[i], 0);
    return { score, ax, tipT: tip, endT: end, tip: [X, Y], end: [ex, ey], axis: [ax.dx, ax.dy], board: [px, py], s, sd: r.sd, sure: r.p, dev, cover: got / mass, lenmm: (end - tip) / s, len: (end - tip) / Math.max(1, Math.hypot(N[0] - X, N[1] - Y)), hit: hitAt(px, py, view.rad) };
  };
  // osa zpřesněná jen podle tenké části mezi hrotem a letkou (medián směrnic odolá překryvům)
  const refineAxis = (o) => {
    const { ax, s } = o, m = new Map(), t0 = o.tipT - 2 * s, t1 = o.tipT + 0.68 * (o.endT - o.tipT);
    for (let i = 0; i < all.length; i += 3) { const ex = all[i] - ax.x, ey = all[i + 1] - ax.y, t = ex * ax.dx + ey * ax.dy, u = -ex * ax.dy + ey * ax.dx; if (t < t0 || t > t1 || Math.abs(u) > 6.5 * s) continue; const k = Math.round(t); let b = m.get(k); if (!b) m.set(k, (b = [k, 0, 0, 1e9, -1e9, 0])); b[1] += all[i + 2]; b[2] += all[i + 2] * u; b[3] = Math.min(b[3], u); b[4] = Math.max(b[4], u); b[5]++; }
    const l = [...m.values()].filter((b) => b[5] >= 2 && b[4] - b[3] < 10 * s && b[5] > 0.45 * (b[4] - b[3])).map((b) => [b[0], b[2] / b[1]]).sort((a, b) => a[0] - b[0]); if (l.length < 14 * s) return null;
    const sl = [], st = Math.max(1, (l.length / 50) | 0), span = l[l.length - 1][0] - l[0][0]; for (let i = 0; i < l.length; i += st) for (let j = i + st; j < l.length; j += st) if (l[j][0] - l[i][0] > 0.3 * span) sl.push((l[j][1] - l[i][1]) / (l[j][0] - l[i][0]));
    const k = median(sl), c = median(l.map((e) => e[1] - k * e[0])), z = Math.hypot(1, k); if (Math.abs(k) > 0.12) return null;
    return { x: ax.x - ax.dy * c, y: ax.y + ax.dx * c, dx: (ax.dx - k * ax.dy) / z, dy: (ax.dy + k * ax.dx) / z };
  };
  const list = [];
  for (const c of cand) for (const sign of [1, -1]) { const o = test({ x: c.x, y: c.y, dx: c.dx * sign, dy: c.dy * sign }); if (o) list.push(o); }
  // nejlepší tři osy se zpřesní a posoudí důkladněji (víc pohledů na síť)
  list.sort((a, b) => b.score - a.score); const top = [];
  for (const c of list.slice(0, 3)) { const r = refineAxis(c), a = test(c.ax, true), b = r && test(r, true), o = b && b.score > a.score - 1 ? b : a; if (o) top.push(o); }
  if (!top.length) return null;
  top.sort((a, b) => b.score - a.score);
  const best = top[0], sum = top.reduce((a, o) => a + Math.exp(o.score - best.score), 0);
  // když vyjde víc možných šipek, nese výsledek i ty ostatní s jejich pravděpodobností
  best.w = 1 / sum; best.rivals = top.slice(1).map(({ rivals, ...o }) => ({ ...o, w: Math.exp(o.score - best.score) / sum }));
  return best;
}
export { likely };

// Druhá síť: podívá se na celý terč naráz a řekne, kde je hrot nové šipky.
// Obraz se nejdřív narovná do roviny terče a natočí tak, aby všechny šipky mířily nahoru.
// Stín, displej nebo zhoupnutá starší šipka pak vypadají jinak než nová šipka.
import { apply, project } from './homography.js';

export const G = 192, C = 11, SPAN = 1.25; // mřížka 192×192 přes ±1,25 poloměru, 11 vrstev
const S = 2 * SPAN / G;

/** Kam se promítne bod nad terčem: směr „nahoru“ pro natočení a patka kamery v souřadnicích terče. */
export function frame(view) {
  const up = (x, y, z = 0.35) => { const [u, v] = project(view.P, x, y, z), [X, Y] = apply(view.inv, u, v); return [X - x, Y - y]; };
  const [dx, dy] = up(0, 0), n = Math.hypot(dx, dy) || 1;
  return { c: dy / n, s: dx / n, up }; // otočení terč → mřížka: směr d míří nahoru
}
/** Mřížka → terč. */
export const toBoard = (f, gx, gy) => { const x = (gx + 0.5) * S - SPAN, y = SPAN - (gy + 0.5) * S; return [x * f.c + y * f.s, -x * f.s + y * f.c]; };
export const toGrid = (f, X, Y) => { const x = X * f.c - Y * f.s, y = X * f.s + Y * f.c; return [(x + SPAN) / S - 0.5, (SPAN - y) / S - 0.5]; };

/** Narovnaný vstup pro síť, uint8. ref, cur = srovnané snímky, D = mapa změny, empty = prázdný terč (kde už šipky byly). */
export function canon(view, f, ref, cur, D, empty) {
  const { w, h, H } = view, o = new Uint8Array(G * G * C), Q = 3, R = ref.c, K = cur.c, E = empty?.c, a = new Float32Array(9);
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    a.fill(0); let n = 0;
    for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) {
      const [X, Y] = toBoard(f, gx + (i - 1) / Q, gy + (j - 1) / Q), [u, v] = apply(H, X, Y); if (!(u >= 0 && v >= 0 && u < w - 1 && v < h - 1)) continue;
      const x = u | 0, y = v | 0, fx = u - x, fy = v - y, p = y * w + x, A = (1 - fx) * (1 - fy), B = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy; n++;
      for (let k = 0; k < 3; k++) { a[k] += R[k][p] * A + R[k][p + 1] * B + R[k][p + w] * c + R[k][p + w + 1] * d; a[3 + k] += K[k][p] * A + K[k][p + 1] * B + K[k][p + w] * c + K[k][p + w + 1] * d; }
      a[6] += Math.min(20, Math.max(D[p], D[p + 1], D[p + w], D[p + w + 1]));
      if (E) { let m = 0; for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(R[k][p] - E[k][p])); a[7] += Math.min(60, m); }
    }
    const q = (gy * G + gx) * C; if (!n) o[q + 8] = 128; else {
      for (let k = 0; k < 6; k++) o[q + k] = Math.max(0, Math.min(255, a[k] / n)); o[q + 6] = (a[6] / n) * 12.7; o[q + 7] = (a[7] / n) * 4.2;
      const lr = a[0] + a[1] + a[2] + 24 * n, lc = a[3] + a[4] + a[5] + 24 * n; o[q + 8] = Math.max(0, Math.min(255, 128 + 64 * Math.log(lc / lr)));
    }
  }
  // směr a délka, kudy by v daném místě mířila šipka (počítá se řídce, mění se pomalu)
  const M = 13, st = (G - 1) / (M - 1), vx = new Float32Array(M * M), vy = new Float32Array(M * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const [X, Y] = toBoard(f, i * st, j * st), [dx, dy] = f.up(X, Y), l = 1; vx[j * M + i] = (dx * f.c - dy * f.s) * l; vy[j * M + i] = (dx * f.s + dy * f.c) * l; }
  for (let gy = 0; gy < G; gy++) { const v = Math.min(M - 1.001, gy / st), y = v | 0, fy = v - y; for (let gx = 0; gx < G; gx++) { const u = Math.min(M - 1.001, gx / st), x = u | 0, fx = u - x, i = y * M + x, mix = (t) => (t[i] * (1 - fx) + t[i + 1] * fx) * (1 - fy) + (t[i + M] * (1 - fx) + t[i + M + 1] * fx) * fy, q = (gy * G + gx) * C; o[q + 9] = Math.max(0, Math.min(255, 128 + 200 * mix(vx))); o[q + 10] = Math.max(0, Math.min(255, 128 + 200 * mix(vy))); } }
  return o;
}
export const norm = (o) => { const x = new Float32Array(o.length); for (let i = 0; i < o.length; i++) x[i] = o[i] / 128 - 1; return x; };

const act = (a) => { for (let i = 0; i < a.length; i++) if (a[i] < 0) a[i] *= 0.1; return a; };
/** Běžná konvoluce 3×3 s krokem 2. Vstup n×n×i, výstup n/2×n/2×o. */
function conv2(x, n, L) {
  const { in: I, out: O, w, b } = L, m = n >> 1, y = new Float32Array(m * m * O);
  for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
    const q = (r * m + c) * O; for (let o = 0; o < O; o++) y[q + o] = b[o];
    for (let j = 0; j < 3; j++) { const Y = 2 * r + j - 1; if (Y < 0 || Y >= n) continue; for (let i = 0; i < 3; i++) { const X = 2 * c + i - 1; if (X < 0 || X >= n) continue;
      const p = (Y * n + X) * I, k = (j * 3 + i) * I * O; for (let u = 0; u < I; u++) { const v = x[p + u]; if (v === 0) continue; const z = k + u * O; for (let o = 0; o < O; o++) y[q + o] += v * w[z + o]; } } }
  }
  return y;
}
/** Konvoluce po jednotlivých kanálech (s dilatací). */
function depth(x, n, L, dil) {
  const { k, out: O, w, b } = L, h = (k - 1) >> 1, y = new Float32Array(n * n * O);
  for (let i = 0; i < y.length; i += O) for (let o = 0; o < O; o++) y[i + o] = b[o];
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
    const dy = (j - h) * dil, dx = (i - h) * dil, z = (j * k + i) * O, r0 = Math.max(0, -dy), r1 = Math.min(n, n - dy), c0 = Math.max(0, -dx), c1 = Math.min(n, n - dx);
    for (let r = r0; r < r1; r++) { let q = (r * n + c0) * O, p = ((r + dy) * n + c0 + dx) * O; for (let c = c0; c < c1; c++, q += O, p += O) for (let o = 0; o < O; o++) y[q + o] += x[p + o] * w[z + o]; }
  }
  return y;
}
/** Konvoluce 1×1. */
function point(x, n, L) {
  const { in: I, out: O, w, b } = L, y = new Float32Array(n * n * O);
  for (let q = 0, p = 0; q < y.length; q += O, p += I) { for (let o = 0; o < O; o++) y[q + o] = b[o]; for (let u = 0; u < I; u++) { const v = x[p + u], z = u * O; for (let o = 0; o < O; o++) y[q + o] += v * w[z + o]; } }
  return y;
}
const add = (a, b) => { for (let i = 0; i < a.length; i++) a[i] += b[i]; return a; };

/** Projde sítí. Vrací { p: pravděpodobnost hrotu v mřížce 96×96, none: pravděpodobnost, že žádná nová šipka není, of: posuny }. */
export function run(net, input) {
  const L = net.layers, n = G, h = G >> 1, q = G >> 2;
  let a = act(conv2(input, n, L.c0)); a = add(a, point(act(depth(a, h, L.d1, 1)), h, L.p1)); a = act(a);
  let b = act(conv2(a, h, L.c2)); net.dil.forEach((d, i) => { b = add(b, point(act(depth(b, q, L[`d${3 + i}`], d)), q, L[`p${3 + i}`])); }); b = act(b);
  const s = point(b, q, L.u), A = L.u.out, c0 = new Float32Array(h * h * A);
  for (let r = 0; r < h; r++) for (let c = 0; c < h; c++) { const i = (r * h + c) * A, j = ((r >> 1) * q + (c >> 1)) * A; for (let o = 0; o < A; o++) c0[i + o] = s[j + o] + a[i + o]; }
  let c = act(c0); c = act(add(c, point(act(depth(c, h, L.d20, 1)), h, L.p20))); const o = point(c, h, L.o);
  const B = L.c2.out, mean = new Float32Array(B), max = new Float32Array(B).fill(-1e9); for (let i = 0; i < b.length; i += B) for (let k = 0; k < B; k++) { mean[k] += b[i + k]; if (b[i + k] > max[k]) max[k] = b[i + k]; }
  let z = L.z.b[0]; for (let k = 0; k < B; k++) z += (mean[k] / (q * q)) * L.z.w[k] + max[k] * L.z.w[B + k];
  const N = h * h, p = new Float32Array(N), of = new Float32Array(N * 2); let m = z; for (let i = 0; i < N; i++) { if (o[i * 3] > m) m = o[i * 3]; of[i * 2] = o[i * 3 + 1]; of[i * 2 + 1] = o[i * 3 + 2]; }
  let t = Math.exp(z - m); const nz = t; for (let i = 0; i < N; i++) t += p[i] = Math.exp(o[i * 3] - m); for (let i = 0; i < N; i++) p[i] /= t;
  return { p, none: nz / t, of };
}
export const HG = G >> 1;

/** Pohled sítě na dvojici snímků: pravděpodobnost hrotu kolem libovolného bodu terče a nejsilnější místa. */
export function glance(net, view, ref, cur, D, empty) {
  const f = (view.frame ||= frame(view)), r = run(net, norm(canon(view, f, ref, cur, D, empty)));
  const near = (X, Y, rad = 2.3) => { const [gx, gy] = toGrid(f, X, Y), x = gx / 2 - 0.25, y = gy / 2 - 0.25; let s = 0; for (let j = Math.max(0, Math.ceil(y - rad)); j <= Math.min(HG - 1, y + rad); j++) for (let i = Math.max(0, Math.ceil(x - rad)); i <= Math.min(HG - 1, x + rad); i++) if ((i - x) ** 2 + (j - y) ** 2 <= rad * rad) s += r.p[j * HG + i]; return s; };
  const peaks = [], used = new Uint8Array(HG * HG);
  for (let k = 0; k < 4; k++) {
    let b = 0.012, bi = -1; for (let i = 0; i < r.p.length; i++) if (!used[i] && r.p[i] > b) { b = r.p[i]; bi = i; } if (bi < 0) break;
    const x = bi % HG, y = (bi / HG) | 0; let m = 0; for (let j = Math.max(0, y - 3); j <= Math.min(HG - 1, y + 3); j++) for (let i = Math.max(0, x - 3); i <= Math.min(HG - 1, x + 3); i++) { if (!used[j * HG + i]) m += r.p[j * HG + i]; used[j * HG + i] = 1; }
    peaks.push({ at: toBoard(f, (x + r.of[bi * 2]) * 2 + 0.5, (y + r.of[bi * 2 + 1]) * 2 + 0.5), p: m });
  }
  return { near, peaks, none: r.none };
}
/** Váhy: Int16 v base64 + měřítko vrstvy. */
export function unpackBoard(j) {
  const bin = typeof atob === 'function' ? Uint8Array.from(atob(j.data), (c) => c.charCodeAt(0)) : Buffer.from(j.data, 'base64'), v = new Int16Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)), layers = {}; let o = 0;
  for (const [n, L] of Object.entries(j.layers)) { const nw = L.k * L.k * L.in * L.out, w = Float32Array.from(v.subarray(o, o + nw), (e) => e * L.sw); o += nw; const b = Float32Array.from(v.subarray(o, o + L.out), (e) => e * L.sb); o += L.out; layers[n] = { ...L, w, b }; }
  return { layers, dil: j.dil };
}

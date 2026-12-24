// Automatické nalezení terče v obraze. Nezávisí na barvách: všech 20 paprsků se
// sbíhá ve středu (Hough), poměry prstenců určí měřítko a perspektivu a nakonec se
// vše doladí nejmenšími čtverci na skutečné hrany včetně poloměrů prstenců.
import { BOARDS, ORDER } from './board.js';
import { apply, jacobian, rescaleH, solve } from './homography.js';

const RAD = Math.PI / 180;

/** RGBA → 3 vyhlazené kanály Float32 v rozlišení ≤ max px. */
export function planes(img, max) {
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.round(img.width * s), h = Math.round(img.height * s), out = [0, 1, 2].map(() => new Float32Array(w * h));
  if (s === 1) {
    for (let i = 0, j = 0; i < w * h; i++, j += 4) { out[0][i] = img.data[j]; out[1][i] = img.data[j + 1]; out[2][i] = img.data[j + 2]; }
  } else {
    // průměr přes plochu (potlačí dírky v soft terči)
    const cnt = new Float32Array(w * h), W = img.width, d = img.data;
    for (let y = 0; y < img.height; y++) {
      const ty = Math.min(h - 1, (y * s) | 0) * w;
      for (let x = 0, j = y * W * 4; x < W; x++, j += 4) {
        const t = ty + Math.min(w - 1, (x * s) | 0);
        out[0][t] += d[j]; out[1][t] += d[j + 1]; out[2][t] += d[j + 2]; cnt[t]++;
      }
    }
    for (const c of out) for (let i = 0; i < c.length; i++) c[i] /= cnt[i] || 1;
  }
  return { w, h, s: w / img.width, c: out };
}

export function blur(src, w, h, r) {
  // dvakrát box blur ≈ gauss
  const tmp = new Float32Array(w * h), dst = new Float32Array(w * h);
  let a = src;
  for (let pass = 0; pass < 2; pass++) {
    const k = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) {
      let s = 0; const o = y * w;
      for (let x = -r; x <= r; x++) s += a[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) { tmp[o + x] = s * k; s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) { dst[y * w + x] = s * k; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; }
    }
    a = dst;
  }
  return dst;
}

/** Gradient z kanálu s největší změnou. */
export function gradient(pl, r) {
  const { w, h } = pl, n = w * h, gx = new Float32Array(n), gy = new Float32Array(n), mag = new Float32Array(n);
  for (const c of pl.c) {
    const b = r ? blur(c, w, h, r) : c;
    for (let y = 1; y < h - 1; y++)
      for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        const dx = b[i + 1] - b[i - 1], dy = b[i + w] - b[i - w], m = dx * dx + dy * dy;
        if (m > mag[i]) { mag[i] = m; gx[i] = dx; gy[i] = dy; }
      }
  }
  for (let i = 0; i < n; i++) mag[i] = Math.sqrt(mag[i]);
  return { w, h, gx, gy, mag };
}

const quantile = (arr, q) => { const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, (s.length * q) | 0)]; };

function edgeList(g, frac) {
  const { w, h, gx, gy, mag } = g, th = Math.max(4, quantile(mag, 1 - frac)), e = [];
  for (let y = 2; y < h - 2; y++)
    for (let x = 2, i = y * w + 2; x < w - 2; x++, i++) {
      const m = mag[i];
      if (m < th) continue;
      // jen hřeben gradientu
      const nx = gx[i] / m, ny = gy[i] / m, a = i + Math.round(ny) * w + Math.round(nx), b = i - Math.round(ny) * w - Math.round(nx);
      if (mag[a] > m || mag[b] > m) continue;
      e.push(x, y, nx, ny, Math.min(m, th * 3));
    }
  return Float32Array.from(e);
}

function centers(e, w, h, count) {
  const q = 2, W = Math.ceil(w / q), H = Math.ceil(h / q), acc = new Float32Array(W * H);
  const reach = Math.max(w, h) * 0.42;
  for (let i = 0; i < e.length; i += 5) {
    const x = e[i] / q, y = e[i + 1] / q, dx = -e[i + 3], dy = e[i + 2], v = Math.sqrt(e[i + 4]), R = reach / q;
    for (let t = -R; t <= R; t++) {
      if (t > -5 && t < 5) continue;
      const X = (x + dx * t + 0.5) | 0, Y = (y + dy * t + 0.5) | 0;
      if (X >= 0 && Y >= 0 && X < W && Y < H) acc[Y * W + X] += v;
    }
  }
  const s = blur(acc, W, H, 1), base = blur(acc, W, H, Math.round(W / 14)), out = [];
  for (let i = 0; i < s.length; i++) s[i] = s[i] - base[i];
  for (let k = 0; k < count; k++) {
    let b = -1, bi = 0;
    for (let i = 0; i < s.length; i++) if (s[i] > b) { b = s[i]; bi = i; }
    const X = bi % W, Y = (bi / W) | 0;
    out.push([(X + 0.5) * q, (Y + 0.5) * q, b]);
    const R = Math.round(W / 40) + 2;
    for (let y = Math.max(0, Y - R); y <= Math.min(H - 1, Y + R); y++) for (let x = Math.max(0, X - R); x <= Math.min(W - 1, X + R); x++) s[y * W + x] = -1;
  }
  return out;
}

const NB = 720; // úhlové biny na celý kruh
function spokeHistogram(e, cx, cy, size) {
  const hist = new Float32Array(NB);
  for (let i = 0; i < e.length; i += 5) {
    const dx = e[i] - cx, dy = e[i + 1] - cy, r = Math.hypot(dx, dy);
    if (r < size * 0.04 || r > size * 0.5) continue;
    if (Math.abs(dx * e[i + 2] + dy * e[i + 3]) > 1.5 + r * 0.025) continue;
    const a = ((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1) * NB;
    hist[a | 0] += Math.sqrt(e[i + 4]);
  }
  const out = new Float32Array(NB);
  for (let i = 0; i < NB; i++) for (let k = -4; k <= 4; k++) out[i] += Math.min(60, hist[(i + k + NB) % NB]) * (5 - Math.abs(k)) / 25;
  return out;
}

const mat = (beta, rho, gamma) => {
  // M = R(β)·diag(1, ρ)·R(−β)·R(γ)·zrcadlo (osa y terče míří nahoru, v obraze dolů)
  const c = Math.cos(beta), s = Math.sin(beta), a = c * c + rho * s * s, b = (1 - rho) * c * s, d = s * s + rho * c * c;
  const cg = Math.cos(gamma), sg = Math.sin(gamma);
  const m = [a * cg + b * sg, -a * sg + b * cg, b * cg + d * sg, -b * sg + d * cg];
  return [m[0], -m[1], m[2], -m[3]];
};
const hAt = (hist, M, deg) => {
  const x = Math.sin(deg * RAD), y = Math.cos(deg * RAD), a = Math.atan2(M[2] * x + M[3] * y, M[0] * x + M[1] * y);
  return hist[((a / (2 * Math.PI) + 1) % 1 * NB) | 0];
};
function spokeFit(hist) {
  let mean = 0; for (const v of hist) mean += v / NB;
  const score = (b, r, g) => {
    const M = mat(b, r, g); let s = 0;
    for (let k = 0; k < 20; k++) s += Math.sqrt(hAt(hist, M, 9 + 18 * k)) - Math.sqrt(hAt(hist, M, 18 * k));
    return s;
  };
  const top = [];
  for (const rho of [1, 0.9, 0.8, 0.7, 0.6, 0.5])
    for (let b = 0; b < (rho === 1 ? 1 : 180); b += 15)
      for (let g = -9; g < 9; g += 2) top.push([score(b * RAD, rho, g * RAD), b * RAD, rho, g * RAD]);
  top.sort((a, b) => b[0] - a[0]);
  let best = [-1e9];
  for (const t of top.slice(0, 6)) {
    let cur = t.slice(), st = [8 * RAD, 0.06, 1.5 * RAD];
    for (let it = 0; it < 14; it++) {
      let moved = false;
      for (let p = 0; p < 3; p++) for (const d of [-1, 1]) {
        const n = cur.slice(); n[p + 1] += d * st[p];
        if (n[2] > 1 || n[2] < 0.4) continue;
        n[0] = score(n[1], n[2], n[3]);
        if (n[0] > cur[0]) { cur = n; moved = true; }
      }
      if (!moved) st = st.map((v) => v / 2);
    }
    if (cur[0] > best[0]) best = cur;
  }
  return { score: best[0] / (20 * Math.sqrt(mean + 1)), M: mat(best[1], best[2], best[3]) };
}

/** Najde měřítko a perspektivu z prstenců podél paprsků. */
function ringFit(g, cx, cy, M, rad) {
  const { w, h, gx, gy } = g, size = Math.max(w, h), nR = size >> 1, rays = [];
  const det = M[0] * M[3] - M[1] * M[2];
  for (let k = 0; k < 20; k++)
    for (const off of [-4.5, 4.5]) {
      const a = (k * 18 + off) * RAD, u = [Math.sin(a), Math.cos(a)];
      const dx = M[0] * u[0] + M[1] * u[1], dy = M[2] * u[0] + M[3] * u[1], len = Math.hypot(dx, dy);
      // normála elipsy ∝ M^{-T} u
      let nx = (M[3] * u[0] - M[2] * u[1]) / det, ny = (-M[1] * u[0] + M[0] * u[1]) / det; const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
      const p = new Float32Array(nR);
      for (let r = 4; r < nR; r++) {
        const x = Math.round(cx + (dx / len) * r), y = Math.round(cy + (dy / len) * r);
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) break;
        const i = y * w + x; p[r] = Math.min(40, Math.abs(gx[i] * nx + gy[i] * ny));
      }
      const q = new Float32Array(nR);
      for (let r = 2; r < nR - 2; r++) q[r] = Math.max(p[r - 1], p[r], p[r + 1], 0.6 * p[r - 2], 0.6 * p[r + 2]);
      let m = 0; for (const v of q) m += v / nR;
      rays.push({ u, len, q, m });
    }
  let best = { s: -1 };
  const rings = [rad.bo, rad.ti, rad.to, rad.di, 1], wt = [0.6, 1, 1, 1, 1.2], mid = [(rad.bo + rad.ti) / 2, (rad.to + rad.di) / 2, 1.06];
  const test = (sc, hx, hy) => {
    let s = 0;
    for (const { u, len, q } of rays) {
      const k = hx * u[0] + hy * u[1];
      for (let j = 0; j < 5; j++) { const r = rings[j]; s += (q[((len * sc * r) / (1 + k * r)) | 0] || 0) * wt[j]; }
      for (const r of mid) s -= 0.7 * (q[((len * sc * r) / (1 + k * r)) | 0] || 0);
    }
    return s;
  };
  for (let sc = size * 0.12; sc < size * 0.62; sc *= 1.022)
    for (let hx = -0.32; hx <= 0.33; hx += 0.08) for (let hy = -0.32; hy <= 0.33; hy += 0.08) {
      const s = test(sc, hx, hy);
      if (s > best.s) best = { s, sc, hx, hy };
    }
  let st = [best.sc * 0.012, 0.04];
  for (let it = 0; it < 6; it++) {
    for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const n = [best.sc + a * st[0], best.hx + b * st[1], best.hy + c * st[1]], s = test(...n);
      if (s > best.s) best = { s, sc: n[0], hx: n[1], hy: n[2] };
    }
    st = st.map((v) => v * 0.7);
  }
  const { sc, hx, hy } = best;
  return { score: best.s, H: [M[0] * sc + cx * hx, M[1] * sc + cx * hy, cx, M[2] * sc + cy * hx, M[3] * sc + cy * hy, cy, hx, hy, 1] };
}

/** Vážené těžiště hran podél normály v okně ±win px. */
function snap(g, x, y, nx, ny, win, k) {
  const { w, h, gx, gy } = g;
  let best = 0, bd = 0;
  for (let d = -win; d <= win; d += 0.5) {
    const X = x + nx * d, Y = y + ny * d;
    if (X < 1 || Y < 1 || X >= w - 2 || Y >= h - 2) return null;
    const ix = X | 0, iy = Y | 0, fx = X - ix, fy = Y - iy, i = iy * w + ix;
    const f = (A) => (A[i] * (1 - fx) + A[i + 1] * fx) * (1 - fy) + (A[i + w] * (1 - fx) + A[i + w + 1] * fx) * fy;
    const v = Math.abs(f(gx) * nx + f(gy) * ny);
    if (v > best) { best = v; bd = d; }
  }
  if (best < 3) return null;
  // mean-shift kolem maxima: dělicí žebro má hranu z obou stran, hranice je uprostřed
  const n = Math.ceil((win + 3 * k) * 2), prof = new Float32Array(2 * n + 1);
  for (let j = -n; j <= n; j++) {
    const X = Math.round(x + nx * j * 0.5), Y = Math.round(y + ny * j * 0.5);
    if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1) continue;
    const i = Y * w + X; prof[j + n] = Math.abs(gx[i] * nx + gy[i] * ny);
  }
  let c = bd;
  for (let it = 0; it < 4; it++) {
    let t = 0, td = 0;
    for (let j = Math.max(-n, Math.ceil((c - 2.5 * k) * 2)); j <= Math.min(n, (c + 2.5 * k) * 2); j++) {
      const d = j * 0.5, v = prof[j + n] * Math.exp(-0.5 * ((d - c) / k) ** 2);
      t += v; td += v * d;
    }
    c = td / t;
  }
  return { d: c, m: best };
}

/** Společný posun dvou souběžných hran (vnitřní a vnější okraj prstence) – nesplete si je mezi sebou. */
function snapPair(g, a, b, nx, ny, win) {
  const { w, h, gx, gy } = g;
  const at = (x, y) => {
    const X = Math.round(x), Y = Math.round(y);
    if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1) return -1;
    const i = Y * w + X; return Math.abs(gx[i] * nx + gy[i] * ny);
  };
  let best = 0, bd = null;
  for (let d = -win; d <= win; d += 0.5) {
    const p = at(a[0] + nx * d, a[1] + ny * d), q = at(b[0] + nx * d, b[1] + ny * d);
    if (p < 0 || q < 0) return null;
    const v = Math.sqrt(Math.min(p, 40) * Math.min(q, 40)) * (1 - 0.3 * (d / win) ** 2);
    if (v > best) { best = v; bd = d; }
  }
  return best < 2.5 ? null : bd;
}

/**
 * Doladí homografii (a poměry prstenců) na hrany. g = gradient v rozlišení, ve kterém je H.
 * Vrací { H, rad, rms (v poloměrech terče), inliers }.
 */
export function refine(g, H, rad, { wins = [9, 6, 4, 3, 2.5], pairs = 2, fitRings = true } = {}) {
  H = H.slice(); rad = { ...rad };
  const names = ['bo', 'ti', 'to', 'di', 'bi'], prior = { ...rad };
  let info = { inliers: 0, rms: 1 };
  const scale = Math.sqrt(Math.abs(H[0] * H[4] - H[1] * H[3]));
  const kern = Math.max(1.4, scale * 0.0085);
  wins.forEach((win0, it) => {
    const win = win0 * Math.max(1, scale / 230), usePairs = it < pairs, useRings = fitRings && it >= pairs;
    const n = 8 + (useRings ? 5 : 0), A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
    let cnt = 0, ok = 0, sq = 0;
    const obs = [];
    const add = (X, Y, tx, ty, ring, w, forced) => {
      cnt++;
      const [x, y] = apply(H, X, Y), J = jacobian(H, X, Y);
      let ux = J[0] * tx + J[1] * ty, uy = J[2] * tx + J[3] * ty; const l = Math.hypot(ux, uy); const nx = -uy / l, ny = ux / l;
      const o = forced === undefined ? snap(g, x, y, nx, ny, win, kern) : forced && { d: forced.d * Math.sign(forced.nx * nx + forced.ny * ny) };
      if (!o || Math.abs(o.d) > win) return;
      const W = H[6] * X + H[7] * Y + 1;
      const row = [nx * X / W, nx * Y / W, nx / W, ny * X / W, ny * Y / W, ny / W, -(nx * x + ny * y) * X / W, -(nx * x + ny * y) * Y / W];
      if (useRings) {
        const rr = Math.hypot(X, Y);
        for (const q of names) row.push(ring === q ? (nx * (J[0] * X + J[1] * Y) + ny * (J[2] * X + J[3] * Y)) / rr : 0);
      }
      obs.push([row, o.d, w, Math.sqrt(Math.abs(J[0] * J[3] - J[1] * J[2]))]);
    };
    for (let k = 0; k < 20; k++) {
      const a = (9 + 18 * k) * RAD, s = Math.sin(a), c = Math.cos(a);
      for (let r = rad.bo + 0.1; r < 0.99; r += 0.045) if (Math.abs(r - rad.ti) > 0.025 && Math.abs(r - rad.to) > 0.025 && Math.abs(r - rad.di) > 0.025) add(s * r, c * r, s, c, null, 1);
      for (const off of [-6, -3, 0, 3, 6]) {
        const t = (18 * k + off) * RAD, S = Math.sin(t), C = Math.cos(t);
        for (const [i, o] of [['di', 'do'], ['ti', 'to']]) {
          let f;
          if (usePairs) {
            const pi = apply(H, S * rad[i], C * rad[i]), po = apply(H, S * rad[o], C * rad[o]), J = jacobian(H, S * rad[o], C * rad[o]);
            const ux = J[0] * C - J[1] * S, uy = J[2] * C - J[3] * S, l = Math.hypot(ux, uy), nx = -uy / l, ny = ux / l;
            const d = snapPair(g, pi, po, nx, ny, win);
            f = d === null ? null : { d, nx, ny };
          }
          add(S * rad[o], C * rad[o], C, -S, o, 1, f); add(S * rad[i], C * rad[i], C, -S, i, 1, f);
        }
        if (off % 6 === 0) add(S * rad.bo, C * rad.bo, C, -S, 'bo', 0.7);
        if (off === 0 && it > pairs) add(S * rad.bi, C * rad.bi, C, -S, 'bi', 0.5);
      }
    }
    // robustní váhy (Tukey)
    const med = quantile(obs.map((o) => Math.abs(o[1])), 0.5) || 0.3, cT = Math.max(1, med * 4.5);
    for (const [row, d, w, J] of obs) {
      if (Math.abs(d) > cT) continue;
      const u = w * (1 - (d / cT) ** 2) ** 2; ok++; sq += (d / J) ** 2;
      for (let r = 0; r < n; r++) { b[r] += u * row[r] * d; for (let c = r; c < n; c++) A[r][c] += u * row[r] * row[c]; }
    }
    if (useRings) names.forEach((q, i) => { const l = (q === 'bi' ? 4 : 0.4) * obs.length * 0.002 * scale * scale; A[8 + i][8 + i] += l; b[8 + i] += l * (prior[q] - rad[q]); });
    for (let r = 0; r < n; r++) for (let c = 0; c < r; c++) A[r][c] = A[c][r];
    for (let r = 0; r < 8; r++) A[r][r] *= 1.0001;
    const s = ok > 60 && solve(A, b);
    if (s) {
      for (let i = 0; i < 8; i++) H[i] += s[i];
      if (useRings) names.forEach((q, i) => { rad[q] += Math.max(-0.02, Math.min(0.02, s[8 + i])); });
    }
    info = { inliers: ok / cnt, rms: Math.sqrt(sq / Math.max(1, ok)) };
  });
  const sane = rad.bi > 0.015 && rad.bi < rad.bo - 0.02 && rad.bo < 0.2 && rad.ti > 0.45 && rad.to > rad.ti + 0.02 && rad.to < 0.75 && rad.di > rad.to + 0.15 && rad.di < 0.98;
  return { H, rad: sane ? rad : prior, sane, ...info };
}

/** Tmavost lichých/sudých polí: 20 bývá tmavá. Vrací > 0, když je pole „20“ tmavší než sousedi. */
function parity(pl, H) {
  let s = 0;
  for (let k = 0; k < 20; k++) for (const r of [0.35, 0.45, 0.78]) {
    const a = 18 * k * RAD, [x, y] = apply(H, Math.sin(a) * r, Math.cos(a) * r), i = Math.round(y) * pl.w + Math.round(x);
    if (x < 0 || y < 0 || x >= pl.w || y >= pl.h) continue;
    s += (k % 2 ? 1 : -1) * (pl.c[0][i] + pl.c[1][i] + pl.c[2][i]);
  }
  return s / 180;
}
export function rotateH(H, steps) {
  const a = steps * 18 * RAD, c = Math.cos(a), s = Math.sin(a);
  return [H[0] * c - H[1] * s, H[0] * s + H[1] * c, H[2], H[3] * c - H[4] * s, H[3] * s + H[4] * c, H[5], H[6] * c - H[7] * s, H[6] * s + H[7] * c, 1];
}

/**
 * Hlavní vstup. img = { data: RGBA, width, height }.
 * Vrací { H (terč → px původního obrazu), rad, confidence 0–1 } nebo null.
 */
export function findBoard(img, { boards = ['soft155', 'steel'] } = {}) {
  const pl = planes(img, 480), g = gradient(pl, 1), e = edgeList(g, 0.16), size = Math.max(pl.w, pl.h);
  const cand = [];
  for (const [cx, cy] of centers(e, pl.w, pl.h, 5)) {
    const f = spokeFit(spokeHistogram(e, cx, cy, size));
    cand.push({ cx, cy, ...f });
  }
  cand.sort((a, b) => b.score - a.score);
  let best = null;
  const fine = planes(img, 1100), gf = gradient(fine, fine.w > 800 ? 2 : 1), k = fine.w / pl.w;
  for (const c of cand.slice(0, 3)) for (const name of boards) {
    const r = ringFit(g, c.cx, c.cy, c.M, BOARDS[name]);
    const a = refine(g, r.H, BOARDS[name], { wins: [9, 7, 5, 3.5, 3], pairs: 3 });
    const q = a.inliers * (a.sane ? 1 : 0.6) / (1 + a.rms * 40);
    if (!best || q > best.q) best = { q, ...a, name };
  }
  if (!best) return null;
  let R = refine(gf, rescaleH(best.H, k), best.rad, { wins: [6, 4, 3, 2.5, 2, 2], pairs: 2 });
  // natočení o celé pole: svislice terče má mířit nahoru, nejasnost rozhodne barva pole 20
  let H = R.H;
  const up = (h) => { const [x0, y0] = apply(h, 0, 0), [x1, y1] = apply(h, 0, 0.5); return Math.atan2(x1 - x0, y0 - y1) / RAD; };
  let bestR = null;
  for (let s = -10; s < 10; s++) {
    const h = rotateH(H, s), ang = Math.abs(up(h)), p = parity(fine, h);
    const cost = ang + (p < -4 ? 14 : p < 0 ? 5 : 0);
    if (!bestR || cost < bestR.cost) bestR = { cost, h };
  }
  H = bestR.h;
  const conf = Math.max(0, Math.min(1, (R.inliers - 0.35) / 0.35)) * Math.max(0, Math.min(1, (0.02 - R.rms) / 0.012)) * (R.sane ? 1 : 0.5);
  return { H: rescaleH(H, 1 / fine.s), rad: { ...R.rad, do: 1 }, confidence: conf, inliers: R.inliers, rms: R.rms, board: best.name };
}
/** Doladí ručně zadanou polohu. */
export function refineFrom(img, H0, rad) {
  const f = planes(img, 1100), R = refine(gradient(f, f.w > 800 ? 2 : 1), rescaleH(H0, f.s), rad, { wins: [14, 10, 7, 5, 3.5, 2.5, 2], pairs: 3 });
  const conf = Math.max(0, Math.min(1, (R.inliers - 0.35) / 0.35)) * (R.sane ? 1 : 0.4);
  return { H: rescaleH(R.H, 1 / f.s), rad: { ...R.rad, do: 1 }, confidence: conf };
}
export { ORDER };

// Malá lineární algebra: homografie 3×3 (pole 9 čísel po řádcích, h[8] = 1).

export function solve(A, b) {
  // Gaussova eliminace s pivotem; A je n×n (pole řádků), mění vstup.
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (Math.abs(A[p][i]) < 1e-14) return null;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      if (!f) continue;
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c];
    b[i] /= A[i][i];
  }
  return b;
}

/** Homografie ze 4+ dvojic bodů src → dst (nejmenší čtverce). */
export function fromPoints(src, dst) {
  const A = Array.from({ length: 8 }, () => new Array(8).fill(0)), b = new Array(8).fill(0);
  src.forEach(([x, y], i) => {
    const [u, v] = dst[i];
    for (const [row, t] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]])
      for (let r = 0; r < 8; r++) { b[r] += row[r] * t; for (let c = 0; c < 8; c++) A[r][c] += row[r] * row[c]; }
  });
  const s = solve(A, b);
  return s && [...s, 1];
}

export function apply(h, x, y) {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

export function mul(a, b) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
}
export const norm = (h) => h.map((v) => v / h[8]);

export function inverse(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}

/** Jacobián [dx/dX, dx/dY, dy/dX, dy/dY] homografie v bodě. */
export function jacobian(h, x, y) {
  const w = h[6] * x + h[7] * y + h[8];
  const u = (h[0] * x + h[1] * y + h[2]) / w, v = (h[3] * x + h[4] * y + h[5]) / w;
  return [(h[0] - h[6] * u) / w, (h[1] - h[7] * u) / w, (h[3] - h[6] * v) / w, (h[4] - h[7] * v) / w];
}

export const scaleH = (h, s) => norm([h[0] * s, h[1] * s, h[2] * s, h[3] * s, h[4] * s, h[5] * s, h[6], h[7], h[8]]);
/** Přepočet mezi rozlišeními v indexech pixelů (střed pixelu = celé číslo). */
export const rescaleH = (h, s) => shiftH(scaleH(h, s), s / 2 - 0.5, s / 2 - 0.5);
/** Homografie do výřezu obrazu: levý horní roh (x, y), změna měřítka sx, sy. Střed bodu = celé číslo. */
export function cropH(H, x, y, sx, sy) { const A = [sx, 0, (0.5 - x) * sx - 0.5, 0, sy, (0.5 - y) * sy - 0.5, 0, 0, 1], M = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M.push(A[i * 3] * H[j] + A[i * 3 + 1] * H[3 + j] + A[i * 3 + 2] * H[6 + j]); return M; }
export const shiftH = (h, dx, dy) => norm([h[0] + dx * h[6], h[1] + dx * h[7], h[2] + dx * h[8], h[3] + dy * h[6], h[4] + dy * h[7], h[5] + dy * h[8], h[6], h[7], h[8]]);

/**
 * Póza kamery z homografie terč→obraz. Terč má poloměr 1, optický střed (cx, cy).
 * Vrací { f, R (3 sloupce), t } nebo null; ohnisko se odhadne z ortogonality, jinak se použije fDefault.
 */
export function pose(h, cx, cy, fDefault) {
  const a = [h[0] - cx * h[6], h[3] - cy * h[6], h[6]], b = [h[1] - cx * h[7], h[4] - cy * h[7], h[7]];
  let f = fDefault;
  const d1 = a[2] * b[2], d2 = a[2] * a[2] - b[2] * b[2];
  const f1 = -(a[0] * b[0] + a[1] * b[1]) / d1, f2 = (b[0] * b[0] + b[1] * b[1] - a[0] * a[0] - a[1] * a[1]) / d2;
  const pick = Math.abs(d1) > Math.abs(d2) ? f1 : f2;
  if (Math.max(Math.abs(d1), Math.abs(d2)) > 4e-3 && pick > (fDefault * 0.6) ** 2 && pick < (fDefault * 1.7) ** 2) f = Math.sqrt(pick);
  const r1 = [a[0] / f, a[1] / f, a[2]], r2 = [b[0] / f, b[1] / f, b[2]];
  const n1 = Math.hypot(...r1), n2 = Math.hypot(...r2), s = 2 / (n1 + n2);
  const R1 = r1.map((v) => v / n1), R2 = r2.map((v) => v / n2);
  let R3 = [R1[1] * R2[2] - R1[2] * R2[1], R1[2] * R2[0] - R1[0] * R2[2], R1[0] * R2[1] - R1[1] * R2[0]];
  const t = [((h[2] - cx) / f) * s, ((h[5] - cy) / f) * s, s];
  return { f, cx, cy, R1, R2, R3, t };
}
/** Promítne bod terče (x, y) ve výšce z nad deskou (směrem k hráči). */
export function project(p, x, y, z) {
  const c = [0, 1, 2].map((i) => p.R1[i] * x + p.R2[i] * y + p.R3[i] * z + p.t[i]);
  return [p.cx + (p.f * c[0]) / c[2], p.cy + (p.f * c[1]) / c[2]];
}

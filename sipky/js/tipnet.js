// Malá konvoluční síť, která na proužku podél osy šipky najde konec hrotu.
// Proužek: řádky = vzdálenost po ose od konce letky (1 mm), sloupce = napříč ±7 mm.
export const T = 200, U = 15, CH = 9, LEAD = 8, F = U * CH + 3;

/** Vyřízne proužek. ax = { x, y, dx, dy } (dx, dy míří k letce), end = poloha konce letky na ose [px]. */
export function strip(view, ax, end, s, nominal, ref, cur, D, sh) {
  const { w, h } = view, out = new Float32Array(T * F), R = ref.c, C = cur.c;
  for (let j = 0; j < T; j++) {
    const t = end + (LEAD - j) * s, o = j * F;
    for (let k = 0; k < U; k++) {
      const u = (k - 7) * s, x = ax.x + ax.dx * t - ax.dy * u, y = ax.y + ax.dy * t + ax.dx * u;
      const q = o + k * CH;
      if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) continue;
      const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, i = iy * w + ix;
      const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
      for (let m = 0; m < 3; m++) {
        out[q + m] = (R[m][i] * a + R[m][i + 1] * b + R[m][i + w] * c + R[m][i + w + 1] * d) / 128 - 1;
        out[q + 3 + m] = (C[m][i] * a + C[m][i + 1] * b + C[m][i + w] * c + C[m][i + w + 1] * d) / 128 - 1;
      }
      out[q + 6] = Math.min(20, D[i] * a + D[i + 1] * b + D[i + w] * c + D[i + w + 1] * d) / 10 - 1;
      const n = Math.round(y) * w + Math.round(x);
      out[q + 7] = sh[n] === 1 ? 1 : 0; out[q + 8] = sh[n] === 2 ? 1 : 0;
    }
    out[o + U * CH] = ((j - LEAD) * s) / nominal - 1;
    out[o + U * CH + 1] = nominal / (100 * s) - 0.7;
    out[o + U * CH + 2] = 1;
  }
  return out;
}

/** Dopředný průchod. net = { layers: [{ k, dil, in, out, w, b, skip }] } */
export function run(net, x) {
  let a = x, n = F;
  for (const L of net.layers) {
    const o = new Float32Array(T * L.out), half = (L.k - 1) / 2, w = L.w;
    for (let t = 0; t < T; t++) for (let c = 0; c < L.out; c++) {
      let s = L.b[c];
      for (let k = 0; k < L.k; k++) {
        const p = t + (k - half) * L.dil; if (p < 0 || p >= T) continue;
        const base = p * n, wb = (c * L.k + k) * n;
        let i = 0; for (; i + 3 < n; i += 4) s += w[wb + i] * a[base + i] + w[wb + i + 1] * a[base + i + 1] + w[wb + i + 2] * a[base + i + 2] + w[wb + i + 3] * a[base + i + 3];
        for (; i < n; i++) s += w[wb + i] * a[base + i];
      }
      if (!L.last) s = s > 0 ? s : 0.1 * s;
      o[t * L.out + c] = s + (L.skip ? a[t * n + c] : 0);
    }
    a = o; n = L.out;
  }
  return a; // logity délky T
}

/** Tentýž proužek zrcadlově (osa zůstává). */
export function mirror(x) {
  const o = new Float32Array(x.length);
  for (let j = 0; j < T; j++) { const b = j * F; for (let k = 0; k < U; k++) for (let c = 0; c < CH; c++) o[b + k * CH + c] = x[b + (U - 1 - k) * CH + c]; for (let c = U * CH; c < F; c++) o[b + c] = x[b + c]; }
  return o;
}

/** x = proužek nebo více pohledů na tutéž šipku (výsledky se zprůměrují). prior = { len: obvyklá délka v mm, sd: její poměrná nejistota, see(t): co v tom místě vidí druhá síť (logaritmus) }. Vrací { t: poloha hrotu v mm od konce letky, p: soustředěnost, sd: rozptyl v mm }. */
export function locate(net, x, prior = null) {
  const xs = Array.isArray(x) ? x : [x], l = new Float32Array(T); for (const e of xs) { const r = run(net, e); for (let i = 0; i < T; i++) l[i] += r[i] / xs.length; }
  if (prior) for (let i = 0; i < T; i++) l[i] -= 0.5 * ((i - LEAD - prior.len) / (prior.len * prior.sd)) ** 2;
  if (prior?.see) for (let i = 0; i < T; i++) l[i] += prior.see(i - LEAD);
  let m = -1e9; for (const v of l) if (v > m) m = v;
  const p = l.map((v) => Math.exp(v - m)); let z = 0; for (const v of p) z += v;
  let b = 0; for (let i = 0; i < T; i++) { p[i] /= z; if (p[i] > p[b]) b = i; }
  let s = 0, c = 0; for (let i = Math.max(0, b - 3); i <= Math.min(T - 1, b + 3); i++) { s += p[i]; c += p[i] * i; }
  const at = c / s; let v = 0; for (let i = 0; i < T; i++) v += p[i] * Math.min(900, (i - at) ** 2);
  return { t: at - LEAD, p: s, sd: Math.sqrt(v) };
}

/** Váhy: Int8 v base64 + měřítko vrstvy. */
export function unpack(j) {
  const bin = typeof atob === 'function' ? Uint8Array.from(atob(j.data), (c) => c.charCodeAt(0)) : Buffer.from(j.data, 'base64');
  const i16 = new Int16Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)); let o = 0;
  return { layers: j.layers.map((L) => { const nw = L.in * L.out * L.k, w = Float32Array.from(i16.subarray(o, o + nw), (v) => v * L.sw); o += nw; const b = Float32Array.from(i16.subarray(o, o + L.out), (v) => v * L.sb); o += L.out; return { ...L, w, b }; }) };
}

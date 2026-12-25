// Geometrie terče: pořadí čísel, poloměry prstenců a převod bodu na zásah.
// Souřadnice: x doprava, y nahoru, střed terče = [0, 0], vnější okraj double = 1.

export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

// Poloměry vůči vnějšímu okraji double. mm = skutečný poloměr double (kvůli tolerancím).
export const BOARDS = {
  soft155: { name: 'Soft 15,5″ (Granboard, kavárenské automaty)', mm: 197, bi: 0.045, bo: 0.112, ti: 0.565, to: 0.625, di: 0.94, do: 1 },
  soft132: { name: 'Elektronický 13,2″ (domácí terče)', mm: 168, bi: 0.045, bo: 0.108, ti: 0.575, to: 0.63, di: 0.942, do: 1 },
  steel: { name: 'Klasický (sisal, turnajové rozměry)', mm: 170, bi: 6.35 / 170, bo: 15.9 / 170, ti: 99 / 170, to: 107 / 170, di: 162 / 170, do: 1 },
};
export const RINGS = ['bi', 'bo', 'ti', 'to', 'di', 'do'];

/** Zásah: { n: 1–20 | 25 | 0, m: 0–3 } — 25/m2 je střed, n 0 je mimo. */
export const MISS = Object.freeze({ n: 0, m: 0 });
export const dart = (n, m = 1) => ({ n, m });
export const value = (d) => d.n * d.m;

export function hitAt(x, y, rad) {
  const r = Math.hypot(x, y);
  if (r <= rad.bi) return dart(25, 2);
  if (r <= rad.bo) return dart(25, 1);
  if (r > rad.do) return dart(0, 0);
  const a = (Math.atan2(x, y) * 180) / Math.PI;
  const n = ORDER[Math.floor((((a + 9) % 360) + 360) % 360 / 18)];
  const m = r > rad.ti && r <= rad.to ? 3 : r > rad.di ? 2 : 1;
  return dart(n, m);
}

export const same = (a, b) => !!a && !!b && a.n === b.n && a.m === b.m;

/** Krátký zápis: T20, D16, 5, BULL, 25, 0 */
export function label(d) {
  if (!d || d.n === 0) return '0';
  if (d.n === 25) return d.m === 2 ? 'BULL' : '25';
  return (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.n;
}
export function parse(s) {
  if (s === 'BULL') return dart(25, 2);
  if (s === '25') return dart(25, 1);
  const m = s[0] === 'T' ? 3 : s[0] === 'D' ? 2 : 1;
  const n = +s.replace(/^[TD]/, '');
  return n ? dart(n, m) : dart(0, 0);
}

/** Střed pole v souřadnicích terče (pro kreslení a pro soupeře). */
export function centerOf(d, rad = BOARDS.soft155) {
  if (d.n === 25) return d.m === 2 ? [0, 0] : [0, (rad.bi + rad.bo) / 2];
  if (d.n === 0) return [0, 1.12];
  const r = d.m === 3 ? (rad.ti + rad.to) / 2 : d.m === 2 ? (rad.di + rad.do) / 2 : (rad.to + rad.di) / 2;
  const a = (ORDER.indexOf(d.n) * 18 * Math.PI) / 180;
  return [Math.sin(a) * r, Math.cos(a) * r];
}

/**
 * Nejistý zásah: rozloží pravděpodobnost polohy (σ) mezi pole.
 * Vrací pole [{ d, p }] seřazené od nejpravděpodobnějšího.
 */
export function likely(x, y, rad, sx, sy = sx, ang = 0) {
  const out = new Map();
  const c = Math.cos(ang), s = Math.sin(ang);
  let sum = 0;
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++) {
      const u = i * 0.6, v = j * 0.6, w = Math.exp(-(u * u + v * v) / 2);
      const d = hitAt(x + u * sx * c - v * sy * s, y + u * sx * s + v * sy * c, rad);
      const k = d.n * 4 + d.m;
      const e = out.get(k) || { d, p: 0 };
      e.p += w; sum += w; out.set(k, e);
    }
  return [...out.values()].map((e) => ({ d: e.d, p: e.p / sum })).sort((a, b) => b.p - a.p);
}

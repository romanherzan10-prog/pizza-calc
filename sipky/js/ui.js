// Pomocné kreslení: text, ikony, terč.
import { BOARDS, ORDER } from './board.js';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const num = (v, d = 1) => v.toFixed(d).replace('.', ',');
/** Skloňování: plural(3, 'kolo', 'kola', 'kol') */
export const plural = (n, a, b, c) => `${n} ${n === 1 ? a : n >= 2 && n <= 4 ? b : c}`;

const P = {
  back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -4)"/>', gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  stats: '<path d="M5 20V11M12 20V4M19 20v-6"/>', cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', hand: '<path d="M8 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v8c0 4-2 7-6 7-3 0-4.5-1.5-6-4l-2-4a1.5 1.5 0 0 1 2.5-1.5z"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>', mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M5 13a7 7 0 1 0 3-6"/><path d="M9 3L7.5 7.5 12 9"/>', right: '<path d="M19 13a7 7 0 1 1-3-6"/><path d="M15 3l1.5 4.5L12 9"/>',
};
export const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

const arc = (r0, r1, a0, a1) => {
  const p = (r, a) => { const t = (a * Math.PI) / 180; return `${(Math.sin(t) * r * 100).toFixed(2)} ${(-Math.cos(t) * r * 100).toFixed(2)}`; };
  return `M${p(r1, a0)}A${r1 * 100} ${r1 * 100} 0 0 1 ${p(r1, a1)}L${p(r0, a1)}A${r0 * 100} ${r0 * 100} 0 0 0 ${p(r0, a0)}Z`;
};
/** Terč jako SVG (střed 0,0, okraj double 100). dots = [[x, y, barva?]] */
export function boardSVG({ rad = BOARDS.soft155, dots = [], hot = null, cls = '' } = {}) {
  let s = '<circle r="122" class="b-rim"/>';
  ORDER.forEach((n, i) => {
    const a = i * 18, d = i % 2 === 0, on = (m) => (hot && hot.n === n && hot.m === m ? ' b-hot' : '');
    s += `<path class="${d ? 'b-d' : 'b-l'}${on(1)}" d="${arc(rad.bo, rad.ti, a - 9, a + 9)}${arc(rad.to, rad.di, a - 9, a + 9)}"/><path class="${d ? 'b-r' : 'b-g'}${on(3)}" d="${arc(rad.ti, rad.to, a - 9, a + 9)}"/><path class="${d ? 'b-r' : 'b-g'}${on(2)}" d="${arc(rad.di, rad.do, a - 9, a + 9)}"/>`;
    const t = (a * Math.PI) / 180; s += `<text x="${(Math.sin(t) * 111).toFixed(1)}" y="${(-Math.cos(t) * 111 + 4.6).toFixed(1)}">${n}</text>`;
  });
  s += `<circle r="${rad.bo * 100}" class="b-g${hot?.n === 25 && hot.m === 1 ? ' b-hot' : ''}"/><circle r="${rad.bi * 100}" class="b-r${hot?.n === 25 && hot.m === 2 ? ' b-hot' : ''}"/>`;
  for (const [x, y, c] of dots) s += `<circle cx="${(x * 100).toFixed(1)}" cy="${(-y * 100).toFixed(1)}" r="${dots.length > 60 ? 1.8 : 3.2}" class="b-dot"${c ? ` style="fill:${c}"` : ''}/>`;
  return `<svg class="board ${cls}" viewBox="-124 -124 248 248" role="img" aria-label="Terč">${s}</svg>`;
}

/** Největší číslice, které se do prvku vejdou: nejdřív výška, zbylou šířku vyplní rozšířením písma. */
export function fit(root) {
  for (const el of root.querySelectorAll('[data-fit]')) {
    const sp = el.firstElementChild, W = el.clientWidth, H = el.clientHeight; if (!sp || !W || !H) continue;
    const wide = (st) => { sp.style.fontStretch = st + '%'; return sp.getBoundingClientRect().width / 100; };
    sp.style.fontSize = '100px'; const lo = wide(50), hi = wide(112), size = Math.max(28, Math.min((W * 0.985) / lo, H / 0.73));
    const st = Math.max(50, Math.min(112, 50 + (62 * ((W * 0.97) / size - lo)) / (hi - lo))), w = wide(st);
    sp.style.fontSize = Math.min(size, (W * 0.985) / w) + 'px';
  }
}

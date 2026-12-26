// Zavírání X01: nejlepší cesta na zbývající body s daným počtem šipek.
import { dart, value } from './board.js';

const DOUBLES = [20, 16, 18, 12, 10, 8, 4, 2, 14, 6, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];
const all = [];
for (let n = 20; n >= 1; n--) for (let m = 1; m <= 3; m++) all.push(dart(n, m)); // od nejvyšších: při shodě začíná vyšší číslo
all.push(dart(25, 1), dart(25, 2));

// „cena“ hodu: jak těžké je pole trefit + zažité preference hráčů
function cost(d, last) {
  if (d.n === 25) return d.m === 2 ? 4.4 : 3.1;
  if (d.m === 1) return 1 + (20 - d.n) * 0.004;
  if (d.m === 2) return (last ? 2.6 : 3.3) + DOUBLES.indexOf(d.n) * 0.05;
  return 3 + (20 - d.n) * 0.035;
}
const finishes = (out) => all.filter((d) => out === 'any' || d.m === 2 || (out === 'master' && d.m === 3));
const memo = new Map();

/** Pole šipek, kterými lze zavřít `left` nejvýš `darts` šipkami, nebo null. */
export function route(left, darts = 3, out = 'double', fat = false) {
  if (left < 1 || left > 180 || darts < 1) return null;
  const key = left + '|' + darts + '|' + out + '|' + fat;
  if (memo.has(key)) return memo.get(key);
  let best = null, bc = 1e9;
  const usable = fat ? all.filter((d) => !(d.n === 25 && d.m === 1)) : all;
  for (const d of finishes(out)) if (value(d) === left && !(fat && d.n === 25 && d.m === 1)) { const c = cost(d, true); if (c < bc) { bc = c; best = [d]; } }
  if (darts > 1 && !(best && bc < 4.3)) for (const d of usable) {
    const rest = left - value(d); if (rest < 1) continue;
    const r = route(rest, darts - 1, out, fat); if (!r) continue;
    const c = cost(d, false) + r.reduce((s, e, i) => s + cost(e, i === r.length - 1), 0) + 1.6 * r.length;
    if (c < bc) { bc = c; best = [d, ...r]; }
  }
  memo.set(key, best);
  return best;
}

/** Kam mířit v X01: cesta k zavření, jinak příprava na double. */
export function aimX01(left, darts, out, fat) {
  const r = route(left, darts, out, fat);
  if (r) return r[0];
  if (left > 180) return dart(20, 3);
  const nice = { 40: 0, 32: 0, 36: 1, 24: 1, 20: 2, 16: 1, 8: 2, 12: 3, 28: 3, 4: 4, 2: 5 };
  if (left <= 62 && darts === 1) {
    let b = null, bc = 99;
    for (let n = 1; n <= 20; n++) if (left - n in nice && nice[left - n] < bc) { bc = nice[left - n]; b = dart(n, 1); }
    if (b) return b;
  }
  for (const d of [dart(20, 3), dart(19, 3), dart(18, 3), dart(17, 3), dart(20), dart(19), dart(18), dart(10), dart(5), dart(3), dart(1)]) {
    const rest = left - value(d);
    if (rest > 1 && (darts > 1 || route(rest, 3, out, fat))) return d;
  }
  return dart(1, 1);
}

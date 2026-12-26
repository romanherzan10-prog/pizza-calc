// Vše zůstává v telefonu (localStorage): hráči, poslední nastavení, rozehraná hra, historie.
import { defaults } from './games.js';
import { avg3, first9, mpr, outPct } from './engine.js';

const KEY = 'sipkomat.v1';
export const COLORS = [['#FFC933', 'Žlutá'], ['#6CC1FF', 'Modrá'], ['#FF7B61', 'Korálová'], ['#6FDD8B', 'Zelená'], ['#FF9CCB', 'Růžová'], ['#F3F0E4', 'Bílá'], ['#FF9F43', 'Oranžová'], ['#BFA5FF', 'Fialová']];
const fresh = () => ({
  people: [{ id: 1, name: 'Hráč 1', color: 0, plain: true }, { id: 2, name: 'Hráč 2', color: 1, plain: true }], nextId: 3,
  setup: { game: 'x01', o: {}, players: [{ id: 1 }, { id: 2 }], legs: 1, sets: 1, cam: true },
  voice: { on: true, darts: 'each', left: true, names: true, cheer: true, volume: 1 },
  board: 'soft155', live: null, net: null, history: [], learn: {}, aim: null, send: null, taught: false, // learn = potvrzené hody pro naučení šipek (viz learn.js)
});
let db;
try { db = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; db.voice = { ...fresh().voice, ...db.voice }; db.setup = { ...fresh().setup, ...db.setup }; } catch { db = fresh(); }
export { db };
let t = 0;
export function save(now = false) {
  clearTimeout(t);
  const w = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { db.history.splice(0, Math.ceil(db.history.length / 3)); try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* plné úložiště */ } } };
  if (now) w(); else t = setTimeout(w, 150);
}
export const person = (id) => db.people.find((p) => p.id === id);
export const optionsOf = (game) => ({ ...defaults(game), ...(db.setup.o[game] || {}) });
export function addPerson(name) {
  const used = db.people.map((p) => p.color), color = COLORS.findIndex((_, i) => !used.includes(i));
  const p = { id: db.nextId++, name, color: color < 0 ? db.nextId % COLORS.length : color }; db.people.push(p); return p;
}
/** Souhrn dohrané hry do historie. */
export function record(m, S, read = null) {
  const kpi = S.players.map((p, i) => ({ id: p.id ?? null, name: p.name, bot: p.bot ?? null, color: p.color, win: S.over ? S.over.win.includes(i) : false, legs: p.legs, darts: p.stat.darts, pts: p.stat.pts, first: p.stat.first, firstN: p.stat.firstN, t180: p.stat.t180, t140: p.stat.t140, t100: p.stat.t100, high: p.stat.high, outs: p.stat.outs, tries: p.stat.tries, best: p.stat.best, bestLeg: p.stat.bestLeg, marks: p.stat.marks, main: S.view[i].main, xy: p.stat.xy.slice(-300).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]) }));
  const old = db.history.findIndex((h) => h.at === m.at); if (old >= 0) db.history.splice(old, 1);
  db.history.push({ at: m.at, game: m.cfg.game, o: m.cfg.o, players: kpi, ...(read?.n ? { read } : {}) }); if (db.history.length > 300) db.history.shift(); save();
}
export const unrecord = (m) => { const i = db.history.findIndex((h) => h.at === m.at); if (i >= 0) db.history.splice(i, 1); save(); };
/** Součty hráče přes celou historii. */
export function totals(id) {
  const z = { games: 0, wins: 0, darts: 0, pts: 0, first: 0, firstN: 0, t180: 0, t140: 0, t100: 0, high: 0, outs: 0, tries: 0, best: 0, bestLeg: 0, marks: 0, xy: [], trend: [] }, c = { darts: 0, marks: 0 };
  for (const h of db.history) for (const p of h.players) {
    if (p.id !== id || p.bot !== null) continue;
    z.games++; if (p.win && h.players.length > 1) z.wins++; z.xy.push(...(p.xy || []));
    if (h.game === 'x01') { for (const k of ['darts', 'pts', 'first', 'firstN', 't180', 't140', 't100', 'outs', 'tries']) z[k] += p[k] || 0; z.high = Math.max(z.high, p.high); z.best = Math.max(z.best, p.best); if (p.bestLeg) z.bestLeg = z.bestLeg ? Math.min(z.bestLeg, p.bestLeg) : p.bestLeg; if (p.darts >= 9) z.trend.push(avg3(p)); }
    if (h.game === 'cricket') { c.darts += p.darts; c.marks += p.marks; }
  }
  return { ...z, avg: avg3(z), f9: first9(z), out: outPct(z), mpr: mpr(c), xy: z.xy.slice(-1500) };
}

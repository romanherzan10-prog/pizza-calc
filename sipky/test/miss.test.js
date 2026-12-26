import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, hitAt, label } from '../js/board.js';
import { addDart, editDart, newMatch, next, reading, replay } from '../js/engine.js';
import { Flight, airFor } from '../js/flight.js';
import { fitShift } from '../js/learn.js';
import { choose, surplus, wrong } from '../js/shots.js';
import { applyOp, complete } from '../js/online.js';
import { doubtMiss } from '../js/tracker.js';

const rad = BOARDS.soft155, miss = { n: 0, m: 0 };
const cfg = (o = {}) => ({ game: 'x01', o: { start: 501, in: 'any', out: 'double', bull: 'split' }, legs: 1, sets: 1, players: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }], seed: 1, ...o });

/* Malý obraz 140 × 170 bodů, terč o poloměru 200 mm uprostřed nahoře, 5 mm na bod. */
const W = 140, HH = 170, H = [40, 0, 70, 0, -40, 60, 0, 0, 1], scene = () => Float32Array.from({ length: W * HH }, (_, i) => 90 + ((i * 7) % 5));
const blob = (g, x, y, r, v) => { for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(HH - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(W - 1, x + r); i++) if (Math.hypot(i - x, j - y) <= r) g[j * W + i] = v; return g; };
const film = (draw, n = 40) => { const F = new Flight(W, HH, H, 200); let hit = null; for (let i = -8; i < n; i++) { const e = F.push(10 + i / 30, i < 0 ? scene() : draw(scene(), i / 30, i)); if (e) hit = e; } return hit; };

test('padající šipka je hod mimo, cokoli jiného u terče ne', () => {
  const f = film((g, t) => { const y = 60 + (9.81 * t * t * 1000) / 2 / 5; return y < HH + 5 ? blob(g, 80 + t * 40, y, 3, 200) : g; });
  assert.ok(f, 'pád nepoznán'); assert.ok(f.g > 7000 && f.g < 13000, `zrychlení ${f.g}`);
  assert.equal(film((g, t) => blob(g, 80, 60 + 60 * Math.sin(t * 3), 4, 200)), null, 'věc na šňůře');
  assert.equal(film((g, t) => blob(g, 20 + t * 90, 80, 4, 200)), null, 'vodorovný let');
  assert.equal(film((g, t) => blob(g, 80, 40 + t * 100, 4, 200)), null, 'rovnoměrný pohyb dolů');
  assert.equal(film((g, t) => { const y = 60 + (9.81 * t * t * 1000) / 2 / 5; return y < 110 ? blob(g, 80, y, 3, 200) : blob(g, 80, 110, 3, 200); }), null, 'zastavilo se to uprostřed');
  assert.equal(film((g, t, i) => (i % 3 ? blob(g, 20 + (i % 4) * 6, 14 + (i % 5) * 3, 3, 220) : g), 120), null, 'displej');
  assert.equal(film((g, t) => blob(g, 140 - 70 * Math.sin(t * 2.4), 70 + 40 * t, 34, 170)), null, 'ruka');
});
test('hlídané okolí sahá pod terč a zůstane v obraze', () => {
  const a = airFor([400, 0, 960, 0, -400, 500, 0, 0, 1], 1920, 1080); assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= 1920 && a.y + a.h <= 1080 && Math.max(a.ow, a.oh) === 170); assert.ok(a.y + a.h > 1000);
});

const seen = (x, y, why, p = 0.97) => { const d = hitAt(x, y, rad); return doubtMiss({ type: 'dart', hit: d, p, alt: d.n ? [{ d, p }] : [{ d, p }, { d: hitAt(x * 0.95, y * 0.95, rad), p: 1 - p }], board: [x, y], cands: [], why }, rad); };
test('jasně vedle terče je mimo bez otázky, těsně u drátku se zeptá', () => {
  const sure = { agree: 0.95, none: 0.01, sure: 1, score: 1 };
  let e = seen(0, 1.09, sure); assert.equal(label(e.hit), '0'); assert.ok(e.p > 0.88 && e.alt.length === 1);
  e = seen(0, 1.02, sure); assert.equal(label(e.hit), '0'); assert.ok(e.p < 0.88); assert.equal(label(e.alt[1].d), 'D20');
  e = seen(0, 1.02, { agree: 0.2, none: 0.4, sure: 0.5, score: -1 }); assert.equal(label(e.hit), 'D20', 'bez shody obou sítí se nejdřív nabídne pole'); assert.ok(e.p < 0.88);
});
test('šipka trčící ze zdi, která přes terč jen přečnívá, je mimo s otázkou', () => {
  const e = seen(0.02, 0.6, { agree: 0.001, none: 0.98, sure: 0.9, score: -4 }); assert.equal(label(e.hit), '0'); assert.ok(e.p < 0.88); assert.equal(label(e.alt[1].d), 'T20');
  const c = seen(0.02, 0.6, { agree: 0.02, none: 0.5, sure: 0.98, score: -3.5 }); assert.equal(label(c.hit), 'T20', 'šipka zakrytá starší šipkou zůstane v terči'); assert.ok(c.p < 0.88);
  assert.equal(label(seen(0.02, 0.6, { agree: 0.9, none: 0.02, sure: 0.9, score: 1 }).hit), 'T20');
});

test('úspěšnost čtení počítá opravené, nepřečtené i doplněné šipky', () => {
  const m = newMatch(cfg()); addDart(m, { n: 20, m: 3 }, { auto: 1, x: 0, y: 0.6 }); addDart(m, { n: 5, m: 1 }, { auto: 1, x: 0, y: 0.7 }); addDart(m, miss, { auto: 1, how: 'fill' }); next(m);
  addDart(m, { n: 7, m: 1 }, { hand: 1 }); addDart(m, miss, { hand: 1, how: 'lost' }); addDart(m, { n: 1, m: 1 }); assert.deepEqual(reading(m.log), { n: 5, ok: 3 });
  editDart(m, 1, { n: 20, m: 1 }); assert.equal(m.log[1].was, '5'); editDart(m, 0, { n: 20, m: 3 }); assert.deepEqual(reading(m.log), { n: 5, ok: 2 });
  editDart(m, 1, { n: 12, m: 1 }); assert.equal(m.log[1].was, '5', 'pamatuje si, co četla kamera'); editDart(m, 2, { n: 19, m: 1 }); assert.deepEqual(reading(m.log), { n: 5, ok: 1 }); assert.equal(replay(m).turns[0].darts[2].how, undefined);
});
test('online: nepřečtená šipka drží kolo, dokud ji hráč nezadá', () => {
  const m = newMatch(cfg({ players: [{ name: 'A', side: 'h' }, { name: 'B', side: 'g' }] })), op = (o) => applyOp(m, { a: m.log.at(-1)?.i || '', ...o }, 'h');
  assert.ok(op({ t: 'd', i: 'a', d: { n: 20, m: 1 }, x: {} })); assert.ok(op({ t: 'd', i: 'b', d: miss, x: { how: 'fill', auto: 1 } })); assert.ok(op({ t: 'd', i: 'c', d: miss, x: { how: 'lost', hand: 1 } }));
  assert.equal(complete(replay(m)), false); assert.equal(op({ t: 'n', i: 'd' }), false); assert.ok(op({ t: 'e', r: 'c', d: miss })); assert.ok(op({ t: 'n', i: 'e' }));
});

test('záběry: maže se nejdřív odeslané a správné, posílá se nejdřív opravené', () => {
  const h = (id, x = {}) => ({ id, at: id, a: `a${id}`, b: `b${id}`, size: 100, guess: '20', final: '20', ...x }), l = [h(1), h(2, { final: '5' }), h(3), h(4, { sent: true, final: '1' }), h(5, { guess: null, final: '0', how: 'fill' }), h(6)];
  assert.deepEqual(l.map(wrong), [false, true, false, true, true, false]);
  assert.deepEqual(surplus(l, 300).map((x) => x.id), [4, 1, 3]); assert.deepEqual(surplus(l, 600), []);
  assert.deepEqual(choose(l, 650).map((x) => x.id), [2, 5, 6]); assert.equal(choose(l, 1e6).length, 5);
});

test('posun čtení se naučí z oprav a bez důkazů nic nemění', () => {
  let s = 5; const u = () => (s = (s * 16807) % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(6.283 * u());
  const play = (dx, dy, n) => Array.from({ length: n }, () => { const x = g() * 0.35, y = g() * 0.35, t = hitAt(x, y, rad), px = x + dx + g() * 0.008, py = y + dy + g() * 0.008, h = hitAt(px, py, rad); return [px, py, t.n, t.m, h.n !== t.n || h.m !== t.m]; });
  const [a, b] = fitShift(play(0.035, -0.02, 60), rad); assert.ok(Math.hypot(a + 0.035, b - 0.02) < 0.012, `${a} ${b}`);
  assert.deepEqual(fitShift(play(0, 0, 60), rad), [0, 0]); assert.deepEqual(fitShift(play(0.035, 0, 5), rad), [0, 0]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { hitAt, label, parse, BOARDS, ORDER, centerOf, dart, value, likely } from '../js/board.js';
import { route } from '../js/checkout.js';
import { GAMES, GAME_ORDER, defaults } from '../js/games.js';
import { addDart, avg3, editDart, newMatch, next, replay, undo } from '../js/engine.js';
import { throwAt } from '../js/bot.js';

const match = (game, o = {}, n = 2, extra = {}) => newMatch({ game, o: { ...defaults(game), ...o }, players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'H' + i })), ...extra });
/** "T20 T20 T20 | 5 1 20 |" – svislítko = vyndané šipky */
const play = (m, s) => { for (const t of s.trim().split(/\s+/)) t === '|' ? next(m) : addDart(m, parse(t)); return replay(m); };

test('terč: všechna pole a prstence', () => {
  const rad = BOARDS.steel;
  for (const n of ORDER) for (const m of [1, 2, 3]) { const h = hitAt(...centerOf(dart(n, m), rad), rad); assert.deepEqual(h, dart(n, m)); }
  assert.equal(label(hitAt(0, 0, rad)), 'BULL'); assert.equal(label(hitAt(0, 0.07, rad)), '25'); assert.equal(value(hitAt(0, 1.01, rad)), 0);
  assert.equal(label(hitAt(-0.02, 0.6, rad)), 'T20'); assert.equal(label(hitAt(0.99, 0, rad)), 'D6');
});
test('nejistý zásah na hraně nabídne obě pole', () => {
  const l = likely(0, BOARDS.steel.to, BOARDS.steel, 0.01);
  assert.deepEqual(new Set(l.slice(0, 2).map((e) => label(e.d))), new Set(['T20', '20']));
  assert.ok(Math.abs(l.reduce((s, e) => s + e.p, 0) - 1) < 1e-9);
});

test('zavírání: známé cesty a nemožné zbytky', () => {
  const r = (n, k = 3, o = 'double') => route(n, k, o)?.map(label).join(' ') ?? null;
  assert.equal(r(170), 'T20 T20 BULL'); assert.equal(r(40), 'D20'); assert.equal(r(32), 'D16'); assert.equal(r(2), 'D1');
  assert.equal(r(167), 'T20 T19 BULL'); assert.equal(r(100), 'T20 D20'); assert.equal(r(60), '20 D20');
  for (const n of [169, 168, 166, 165, 163, 162, 159, 1]) assert.equal(r(n), null, String(n));
  for (let n = 2; n <= 170; n++) { const p = route(n, 3, 'double'); if (p) { assert.equal(p.reduce((s, d) => s + value(d), 0), n); assert.equal(p.at(-1).m, 2); } }
  assert.equal(r(180, 3, 'master'), 'T20 T20 T20'); assert.equal(r(1, 1, 'any'), '1'); assert.equal(r(60, 1), null);
});

test('X01: odečet, přehoz, zavření doublem a průměr', () => {
  let s = play(match('x01', { start: 301 }), 'T20 T20 T20 | 20 5 1 | T20 20');
  assert.equal(s.L.p[0].left, 41); assert.equal(s.L.p[1].left, 275); assert.equal(s.cur, 0); assert.equal(s.dartsLeft, 1);
  s = play(match('x01', { start: 301 }), 'T20 T20 T20 | 1 1 1 | T20 20 1 | 0 0 0 | 20 20');
  assert.equal(s.L.p[0].left, 40, 'zavření singlem je přehoz, vrací se na 40'); assert.ok(s.turn.bust && s.turn.closed);
  s = play(match('x01', { start: 301 }), 'T20 T20 T20 | 1 1 1 | T20 20 1 | 0 0 0 | 20 D10');
  assert.deepEqual(s.over.win, [0]); assert.equal(s.players[0].stat.best, 40); assert.equal(s.players[0].stat.bestLeg, 8);
  assert.ok(Math.abs(avg3(s.players[0].stat) - (301 / 8) * 3) < 1e-9);
});
test('X01: zbytek 1 je přehoz jen s doublem, volné zavření ne', () => {
  const a = play(match('x01', { start: 301 }), 'T20 T20 T20 | | T20 20 20 | | 20'); assert.equal(a.L.p[0].left, 21); assert.ok(a.turn.bust);
  const b = play(match('x01', { start: 301, out: 'any' }), 'T20 T20 T20 | | T20 20 20 | | 20'); assert.equal(b.L.p[0].left, 1); assert.ok(!b.turn.bust);
});
test('X01: double in, přehoz v otevíracím kole vrátí i otevření', () => {
  let s = play(match('x01', { start: 301, in: 'double' }), '20 D20 20'); assert.equal(s.L.p[0].left, 241);
  s = play(match('x01', { start: 301, in: 'double' }), '20 20 20'); assert.equal(s.L.p[0].left, 301);
  s = play(match('x01', { start: 301, in: 'master' }), 'T20'); assert.equal(s.L.p[0].left, 241);
});
test('X01: 1001, „vždy 50“ a limit kol', () => {
  assert.equal(play(match('x01', { start: 1001 }), 'T20 T20 T20 |').L.p[0].left, 821);
  assert.equal(play(match('x01', { start: 501, bull: 'fat' }), '25').L.p[0].left, 451);
  const m = match('x01', { start: 501, rounds: 10 }); for (let i = 0; i < 9; i++) play(m, '| |'); const s = play(m, '20 | 5 |'); assert.deepEqual(s.over.win, [0]);
});
test('legy a sety: začínající se střídá, legy se po setu nulují', () => {
  const m = match('x01', { start: 301, out: 'any' }, 2, { legs: 2, sets: 2 }), leg = 'T20 T20 T20 | | T20 T20 1';
  let s = play(m, leg); assert.equal(s.players[0].legs, 1); assert.deepEqual(s.legWin, [0]); assert.ok(!s.over);
  s = play(m, '|'); assert.equal(s.cur, 1, 'druhý leg začíná druhý hráč');
  s = play(m, '| ' + leg); assert.equal(s.players[0].sets, 1); assert.ok(!s.over);
  s = play(m, '|'); assert.equal(s.players[0].legs, 0); assert.equal(s.cur, 0);
  s = play(m, leg + ' | | ' + leg); assert.deepEqual(s.over.win, [0]); assert.equal(s.players[0].sets, 2);
});
test('zpět přes hranici kola a oprava starší šipky', () => {
  const m = match('x01', { start: 501 }); play(m, 'T20 T20 T20 | 5'); undo(m); let s = replay(m); assert.equal(s.cur, 1); assert.equal(s.turn.darts.length, 0);
  undo(m); s = replay(m); assert.equal(s.cur, 0); assert.equal(s.turn.darts.length, 2); assert.equal(s.L.p[0].left, 381);
  editDart(m, 0, dart(20, 1)); s = replay(m); assert.equal(s.L.p[0].left, 421);
});
test('předčasně vyndané šipky doplní nuly', () => { const s = play(match('x01'), 'T20 |'); assert.equal(s.cur, 1); assert.equal(s.L.p[0].left, 441); });

test('Cricket: zavírání, body a výhra jen s vedením', () => {
  const m = match('cricket'); let s = play(m, 'T20 T20 19');
  assert.equal(s.L.p[0].m[20], 3); assert.equal(s.L.p[0].pts, 60); assert.equal(s.players[0].stat.marks, 7);
  s = play(m, '| T20 T20 1'); assert.equal(s.L.p[1].pts, 0, 'zavřené u obou nedává body');
  s = play(m, '| T19 T18 T17 | 0 0 0 | T16 T15 BULL | 0 0 0 | 25'); assert.deepEqual(s.over.win, [0]);
});
test('Cricket: kdo prohrává na body, musí dohrát body', () => {
  const s = play(match('cricket'), 'T20 T20 T20 | T20 T19 T18 | 0 0 0 | T17 T16 T15 | 0 0 0 | BULL BULL'); assert.ok(!s.over); assert.equal(s.L.p[1].pts, 25);
});
test('Cricket cut-throat: body dostává soupeř', () => { const s = play(match('cricket', { mode: 'cut' }, 3), 'T20 T20 0'); assert.deepEqual(s.L.p.map((p) => p.pts), [0, 60, 60]); });

test('Hodiny, Shanghai, Baseball, Count Up', () => {
  let s = play(match('clock', { skip: 'yes' }), '1 D2 5'); assert.equal(s.L.p[0].at, 4);
  const m = match('clock', {}, 1); for (let n = 1; n <= 20; n++) { addDart(m, dart(n)); if (n % 3 === 0) next(m); } s = play(m, '25'); assert.deepEqual(s.over.win, [0]);
  s = play(match('shanghai'), '1 D1 T1'); assert.deepEqual(s.over.win, [0]);
  s = play(match('shanghai'), '1 1 T1 | 2 2 2 | 2 0 0'); assert.deepEqual(s.L.p.map((p) => p.pts), [7, 0]);
  s = play(match('baseball', { rounds: 5 }), 'T1 1 2 | 1 |'); assert.deepEqual(s.L.p.map((p) => p.pts), [4, 1]);
  const t = match('baseball', { rounds: 5 }); for (let i = 0; i < 5; i++) play(t, '| |'); assert.ok(!replay(t).over, 'shoda prodlužuje'); assert.deepEqual(play(t, '6 | |').over.win, [0]);
  const c = match('countup', { rounds: 5 }); for (let i = 0; i < 4; i++) play(c, 'T20 T20 T20 | 1 1 1 |'); s = play(c, '0 0 0 | T20 1 1 |'); assert.deepEqual(s.over.win, [0]); assert.equal(s.L.p[0].pts, 720);
});
test('Killer: vlastní pole udělá killera, životy, vyřazený se přeskočí', () => {
  const m = match('killer', { hit: 'any', lives: 3 }, 3); let s = replay(m); const [a, b, c] = s.L.p.map((p) => p.num); assert.equal(new Set([a, b, c]).size, 3);
  s = play(m, `${b} ${a} ${b}`); assert.equal(s.L.p[1].lives, 2); assert.ok(s.L.p[0].killer);
  s = play(m, `| | | ${b} ${b} ${c} |`); assert.equal(s.L.p[1].lives, 0); assert.equal(s.cur, 2, 'vyřazený hráč se přeskočí');
  s = play(m, `| ${c} ${c}`); assert.deepEqual(s.over.win, [0]);
});
test('Půlení, Vyhazovačka, Bob’s 27, Zavírání', () => {
  let s = play(match('halve', {}, 1), '15 0 0 | 0 0 0 |'); assert.equal(s.L.p[0].pts, 27);
  s = play(match('gotcha'), '20 0 0 | 10 10'); assert.deepEqual(s.L.p.map((p) => p.pts), [0, 20]);
  s = play(match('bobs27', {}, 1), 'D1 0 0 | 2 2 2 |'); assert.equal(s.L.p[0].pts, 25);
  const m = match('bobs27', {}, 1); for (let i = 0; i < 6; i++) play(m, '|'); assert.ok(replay(m).over);
  const f = match('finish', { level: 'easy' }, 1); s = replay(f); const r = route(s.L.p[0].left, 3, 'double'); r.forEach((d) => addDart(f, d)); s = replay(f); assert.equal(s.L.p[0].pts, 1); assert.ok(s.waiting);
});
test('každou hru dohraje počítač do konce', () => {
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const g of GAME_ORDER.filter((x) => x !== 'free')) {
    const m = match(g, {}, GAMES[g].min || 2); let s = replay(m), n = 0;
    while (!s.over && n++ < 3000) { if (s.waiting) next(m); else addDart(m, throwAt(s.target, 5, rnd).d); s = replay(m); }
    assert.ok(s.over, g + ' neskončila');
  }
});
test('úroveň soupeře roste s průměrem', () => {
  let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const avg = [0, 2, 4, 6].map((l) => { let s = 0; for (let i = 0; i < 3000; i++) s += value(throwAt(dart(20, 3), l, rnd).d); return s / 1000; });
  assert.ok(avg[0] < avg[1] && avg[1] < avg[2] && avg[2] < avg[3], avg.join()); console.log('průměry úrovní 1/3/5/7:', avg.map((v) => v.toFixed(0)).join(', '));
});

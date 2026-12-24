import test from 'node:test';
import assert from 'node:assert/strict';
import { complete, applyOp, makeCfg, openRoom, Session } from '../js/online.js';
import { Parser, cleanCode, derive, newCode, packet, seal, unseal, validCode } from '../js/relay.js';
import { replay } from '../js/engine.js';
import { defaults } from '../js/games.js';

const offer = (game = 'x01', o = {}, legs = 1) => ({ game, o: { ...defaults(game), ...o }, legs, sets: 1 });
const rnd = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

/** Dva telefony a síť, která ztrácí, zdvojuje a přehazuje zprávy. */
function world({ seed = 1, loss = 0, dup = 0, lag = 40, game, o, legs } = {}) {
  const r = rnd(seed), W = { t: 1e12, wire: [], ev: { h: [], g: [] }, cut: false }, now = () => W.t;
  const send = (to) => (m) => { if (W.cut || r() < loss) return; const s = JSON.stringify(m); for (let k = 0; k < (r() < dup ? 2 : 1); k++) W.wire.push({ to, s, at: W.t + 5 + r() * lag }); };
  W.boot = (side, N) => { W[side] = new Session(N, send(side === 'h' ? 'g' : 'h'), (k) => W.ev[side].push(k), now); };
  W.run = (ms) => { for (const end = W.t + ms; W.t < end;) { W.t += 10; const due = W.wire.filter((m) => m.at <= W.t).sort((a, b) => a.at - b.at); W.wire = W.wire.filter((m) => m.at > W.t); for (const m of due) W[m.to].recv(JSON.parse(m.s)); if (W.t % 500 === 0) { W.h.tick(); W.g.tick(); } } };
  W.boot('h', openRoom('h', 'X', { name: 'Roman', color: 0 }, offer(game, o, legs))); W.boot('g', openRoom('g', 'X', { name: 'Petr', color: 0 }));
  return W;
}
const d = (n, m = 1) => ({ t: 'd', d: { n, m } });
const same = (W) => assert.deepEqual(W.g.view().log, JSON.parse(JSON.stringify(W.h.view().log)));

test('online: pozvánka, připojení a střídání', () => {
  const W = world(); W.run(3000);
  assert.ok(W.ev.g.includes('offer')); assert.equal(W.g.N.offer.o.start, 501); assert.equal(W.g.view(), null);
  W.g.join({ name: 'Petr', color: 0 }); W.run(300);
  assert.ok(W.ev.h.includes('start') && W.ev.g.includes('start'));
  const c = W.g.view().cfg; assert.deepEqual(c.players.map((p) => p.name), ['Roman', 'Petr']); assert.notEqual(c.players[0].color, c.players[1].color);
  assert.equal(W.g.act(d(20, 3)), false, 'host ještě není na řadě');
  for (let k = 0; k < 3; k++) assert.ok(W.h.act(d(20, 3)));
  assert.equal(W.h.act(d(20, 3)), false, 'čtvrtá šipka'); W.run(200); assert.equal(replay(W.g.view()).L.p[0].left, 321);
  assert.equal(W.g.act({ t: 'n' }), false); assert.ok(W.h.act({ t: 'n' })); W.run(200);
  assert.ok(W.g.act(d(19, 3))); assert.equal(replay(W.g.view()).L.p[1].left, 444, 'vlastní šipka je vidět hned'); W.run(200); same(W);
  assert.equal(replay(W.h.view()).L.p[1].left, 444);
});

test('online: oprava i zpět jen vlastních šipek', () => {
  const W = world(); W.g.join({ name: 'Petr', color: 2 }); W.run(300);
  W.h.act(d(20)); W.h.act(d(20)); W.h.act(d(5)); W.h.act({ t: 'n' }); W.run(200); W.g.act(d(7)); W.run(200);
  const id = W.h.view().log[1].i;
  assert.equal(W.g.act({ t: 'e', r: id, d: { n: 1, m: 1 } }), false); assert.equal(W.h.act({ t: 'u', r: W.h.view().log[2].i }), false, 'soupeř už hodil');
  assert.ok(W.h.act({ t: 'e', r: id, d: { n: 20, m: 3 } })); W.run(200); same(W);
  const S = replay(W.g.view()); assert.equal(S.L.p[0].left, 501 - 85); assert.equal(S.cur, 1); assert.equal(S.turn.darts.length, 1);
  assert.ok(W.g.act({ t: 'u', r: W.g.view().log.at(-1).i })); W.run(200); assert.equal(replay(W.h.view()).turn.darts.length, 0);
  assert.ok(W.h.act({ t: 'u', r: W.h.view().log[2].i }), 'teď se dá vrátit i přes předání'); W.run(200); same(W); assert.equal(replay(W.g.view()).cur, 0);
});

test('online: leg předají oba naráz a odveta začne jednou', () => {
  const W = world({ o: { start: 301, out: 'any' }, legs: 2 }); W.g.join({ name: 'Petr', color: 2 }); W.run(300);
  const leg = () => { const S = replay(W.h.view()), first = S.cur ? 'g' : 'h', second = S.cur ? 'h' : 'g'; if (first === 'g') { for (let k = 0; k < 3; k++) W.g.act(d(1)); W.g.act({ t: 'n' }); W.run(200); } for (let k = 0; k < 3; k++) W.h.act(d(20, 3)); W.h.act({ t: 'n' }); W.run(200); for (let k = 0; k < 3; k++) W.g.act(d(1)); W.g.act({ t: 'n' }); W.run(200); W.h.act(d(20, 3)); W.h.act(d(19, 3)); W.h.act(d(4)); W.run(200); void second; };
  leg(); assert.deepEqual(replay(W.g.view()).legWin, [0]);
  assert.ok(W.h.act({ t: 'n' })); assert.ok(W.g.act({ t: 'n' })); W.run(3000); same(W); assert.equal(replay(W.h.view()).legNo, 2); assert.equal(replay(W.h.view()).cur, 1);
  leg(); assert.ok(replay(W.g.view()).over); const at = W.h.view().at; W.ev.h = []; W.ev.g = [];
  assert.ok(W.g.act({ t: 'again' })); assert.ok(W.h.act({ t: 'again' })); W.run(6000);
  assert.deepEqual([W.ev.h.filter((k) => k === 'start').length, W.ev.g.filter((k) => k === 'start').length], [1, 1]); assert.notEqual(W.h.view().at, at); same(W);
  assert.deepEqual(W.g.view().cfg.players.map((p) => p.name), ['Petr', 'Roman'], 'v odvetě začíná druhý'); assert.equal(W.g.N.pend.length, 0); assert.ok(W.g.act(d(20)));
});

test('online: výpadek, znovunačtení stránky a cizí telefon', () => {
  const W = world(); W.g.join({ name: 'Petr', color: 2 }); W.run(300);
  for (let k = 0; k < 3; k++) W.h.act(d(20)); W.h.act({ t: 'n' }); W.run(200);
  W.cut = true; W.g.act(d(19)); W.g.act(d(18)); W.run(25000); assert.equal(W.g.alive, false); assert.equal(W.h.alive, false); assert.equal(W.h.view().log.length, 4);
  W.boot('g', JSON.parse(JSON.stringify(W.g.N))); W.cut = false; W.run(8000); same(W); assert.equal(W.h.view().log.length, 6, 'tahy z výpadku se doplní'); assert.ok(W.h.alive && W.g.alive);
  W.boot('h', JSON.parse(JSON.stringify(W.h.N))); W.g.act(d(17)); W.g.act({ t: 'n' }); W.run(8000); same(W); assert.equal(replay(W.h.view()).cur, 0);
  const got = []; const X = new Session(openRoom('g', 'X', { name: 'Cizí', color: 1 }), (m) => W.h.recv(m), (k) => got.push(k), () => W.t); const tx = W.h.tx; W.h.tx = (m) => X.recv({ ...m, f: W.h.N.id }); X.tick(); W.h.tx = tx;
  assert.deepEqual(got, ['busy']); assert.equal(X.view(), null);
});

test('online: náhodný zápas se ztrátou třetiny zpráv vyjde na obou stejně', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = rnd(seed * 77), W = world({ seed, loss: 0.33, dup: 0.3, lag: 900, game: seed % 3 ? 'x01' : 'cricket', o: seed % 3 ? { start: 301, out: 'any' } : {} });
    W.g.join({ name: 'Petr', color: 2 }); W.run(20000); let edits = 0;
    for (let k = 0; k < 160; k++) {
      for (const s of ['h', 'g']) {
        const v = W[s].view(), S = replay(v); if (S.over) continue; const last = v.log.findLast((e) => e.t === 'd'), mine = v.log.filter((e) => e.s === s && e.t === 'd'), q = r();
        if (q < 0.06 && last?.s === s) W[s].act({ t: 'u', r: last.i }); else if (q < 0.12 && mine.length) { edits += W[s].act({ t: 'e', r: mine[Math.floor(r() * mine.length)].i, d: { n: 1 + Math.floor(r() * 20), m: 1 + Math.floor(r() * 3) } }); }
        else if (v.cfg.players[S.cur].side === s || S.legWin) W[s].act(S.waiting ? { t: 'n' } : d(1 + Math.floor(r() * 20), 1 + Math.floor(r() * 3)));
      }
      W.run(r() * 1500);
    }
    W.run(40000); same(W); assert.ok(edits > 0 && W.h.view().log.length > 10); assert.equal(W.g.N.pend.length, 0);
  }
});

test('online: podvržený tvar zprávy neprojde do hry', () => {
  const W = world(); W.g.join({ name: '<img src=x>'.repeat(4), color: 99 }); W.run(300); for (let k = 0; k < 3; k++) W.h.act(d(1)); W.h.act({ t: 'n' });
  W.h.recv({ f: W.g.N.id, k: 'op', ops: [{ t: 'd', d: { n: 99, m: 9 }, x: { x: 'a', y: 1, alt: ['<b>', 'T20'] }, i: 'abc', a: '', q: 1, at: W.h.view().at }] });
  const e = W.h.view().log.at(-1); assert.deepEqual(e.d, { n: 0, m: 0 }); assert.deepEqual(e.alt, ['T20']); assert.equal(e.x, undefined); assert.ok(W.h.view().cfg.players[1].name.length <= 16);
  assert.throws(() => W.g.asGuest({ f: W.h.N.id, k: 'full', ep: W.g.N.ep + 1, rev: 99, m: { cfg: { game: 'constructor', players: [] }, log: [] } }));
  assert.equal(applyOp(W.h.view(), { t: 'x' }, 'h'), false); assert.equal(makeCfg(offer(), { name: 'A', color: 7 }, { name: 'B', color: 7 }).players[1].color, 0);
});

test('relay: kód, šifra a skládání paketů', async () => {
  const c = newCode(); assert.ok(validCode(c)); assert.equal(cleanCode(' ' + c.slice(0, 4).toLowerCase() + '-' + c.slice(4)), c); assert.equal(validCode('ABC'), false);
  const a = await derive(c), b = await derive(c), x = await derive(newCode()); assert.equal(a.topic, b.topic); assert.notEqual(a.topic, x.topic);
  const m = await seal(a.key, { ahoj: 'světe' }); assert.deepEqual(await unseal(b.key, m), { ahoj: 'světe' }); await assert.rejects(unseal(x.key, m));
  const big = new Uint8Array(20000).fill(7), all = [packet(0x20, [0, 0]), packet(0x30, [0, 1, 65], big), packet(0xd0, [])], flat = Uint8Array.from(all.flatMap((p) => [...p])), got = [];
  const p = new Parser((t, body) => got.push([t, body.length])); for (let i = 0; i < flat.length; i += 777) p.push(flat.slice(i, i + 777));
  assert.deepEqual(got, [[2, 2], [3, 20000], [13, 0]]);
});

test('druhý hraje, až když je zapsané celé skóre prvního', () => {
  const W = world(); W.g.join({ name: 'Petr', color: 3 }); W.run(300);
  assert.equal(W.g.act(d(20)), false, 'host nehází před hostitelem');
  W.h.act(d(20)); assert.equal(W.h.act({ t: 'n' }), false, 'jedna šipka nestačí');
  W.h.act(d(20)); W.h.act({ ...d(5), x: { alt: ['1'] } }); W.run(200);
  assert.equal(W.h.act({ t: 'n' }), false, 'nejistá šipka čeká na potvrzení'); assert.equal(W.g.act(d(20)), false);
  const S = replay(W.h.view()); assert.equal(S.cur, 0); assert.equal(complete(S), false);
  W.h.act({ t: 'e', r: W.h.view().log.at(-1).i, d: { n: 5, m: 1 } }); assert.ok(W.h.act({ t: 'n' })); W.run(200);
  same(W); assert.equal(replay(W.g.view()).cur, 1); assert.equal(replay(W.g.view()).L.p[0].left, 456); assert.ok(W.g.act(d(20)));
});

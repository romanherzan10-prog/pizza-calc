// Zápas = nastavení + záznam událostí. Stav se vždy dopočítá přehráním záznamu,
// takže „zpět“ i oprava kterékoli šipky dají správný výsledek ve všech hrách.
import { dart, label, value } from './board.js';
import { GAMES } from './games.js';

/** cfg = { game, o: volby, players: [{ id, name, bot }], legs, sets, seed } */
export const newMatch = (cfg) => ({ cfg: { legs: 1, sets: 1, seed: 1, ...cfg }, log: [], at: Date.now() });

const stat = () => ({ darts: 0, pts: 0, first: 0, firstN: 0, t180: 0, t140: 0, t100: 0, high: 0, outs: 0, tries: 0, best: 0, marks: 0, hits: {}, xy: [], bestLeg: 0, legDarts: 0 });

export function replay(match) {
  const { cfg, log } = match, G = GAMES[cfg.game], N = cfg.players.length;
  const S = { players: cfg.players.map((p) => ({ ...p, legs: 0, sets: 0, stat: stat() })), leg: 0, legNo: 0, over: null, turns: [], says: [] };
  const newLeg = () => {
    S.first = S.legNo % N; S.legNo++; S.order = Array.from({ length: N }, (_, k) => (S.first + k) % N); S.round = 1; S.cur = S.first; S.legWin = null;
    S.L = G.start(ctx()); S.players.forEach((p) => { p.stat.legDarts = 0; });
    beginTurn();
  };
  const ctx = () => ({ o: cfg.o, players: cfg.players, t: S.turn ? S.turn.darts : [], round: S.round, order: S.order, seed: cfg.seed, leg: S.legNo });
  const beginTurn = () => { S.turn = null; S.turn = { player: S.cur, round: S.round, leg: S.legNo, darts: [], pts: 0, bust: false, closed: false }; };
  const closeTurn = () => {
    const T = S.turn; if (T.ended) return; T.ended = true;
    const p = S.players[T.player], st = p.stat, raw = T.darts.reduce((s, e) => s + value(e.d), 0);
    T.sum = T.bust ? 0 : T.pts;
    st.darts += T.darts.length; st.legDarts += T.darts.length; st.pts += cfg.game === 'x01' ? T.sum : raw;
    if (T.round <= 3) { st.first += cfg.game === 'x01' ? T.sum : raw; st.firstN += T.darts.length; }
    const s = cfg.game === 'x01' ? T.sum : raw;
    if (s === 180) st.t180++; else if (s >= 140) st.t140++; else if (s >= 100) st.t100++;
    st.high = Math.max(st.high, s);
    S.turns.push(T);
  };
  const win = (w) => {
    S.legWin = w; w.forEach((k) => { S.players[k].legs++; });
    if (w.length === 1 && cfg.game === 'x01') { const st = S.players[w[0]].stat; if (S.L.p[w[0]].left === 0) { st.bestLeg = st.bestLeg ? Math.min(st.bestLeg, st.legDarts) : st.legDarts; } }
    const done = w.filter((k) => S.players[k].legs >= cfg.legs);
    let over = !w.length;
    if (done.length) { done.forEach((k) => { S.players[k].sets++; }); S.setWin = true; if (done.some((k) => S.players[k].sets >= cfg.sets)) over = true; }
    if (over) S.over = { win: done.length ? done.filter((k) => S.players[k].sets >= cfg.sets) : w };
    S.says.push(S.over ? { k: 'match', w: S.over.win } : { k: 'leg', w });
  };
  newLeg();
  for (const e of log) {
    S.says = []; if (S.over) break;
    // online zápas: hod nebo předání od toho, kdo zrovna není na řadě, se přeskočí
    if (e.s !== undefined && e.s !== cfg.players[S.cur].side && !(e.t === 'n' && S.legWin)) continue;
    if (e.t === 'd') {
      if (S.turn.closed) continue;
      let d = dart(e.d.n, e.d.m); if (cfg.o.bull === 'fat' && d.n === 25) d = dart(25, 2);
      const c = ctx(), T = S.turn, st = S.players[T.player].stat;
      if (cfg.game === 'x01') { const q = S.L.p[T.player]; if (q.open && G.route(S.L, T.player, c, 1)) { st.tries++; T.tried = true; } }
      const r = G.dart(S.L, T.player, d, c);
      T.darts.push({ d, x: e.x, y: e.y, alt: e.alt, auto: e.auto, how: e.how, pts: r.pts, log: log.indexOf(e) });
      const key = d.n ? d.n + 'x' + d.m : '0'; st.hits[key] = (st.hits[key] || 0) + 1; if (e.x !== undefined) st.xy.push([e.x, e.y]);
      st.marks += r.marks || 0; if (r.bust) { T.bust = true; } else T.pts += r.pts;
      S.says.push({ k: 'dart', d, pts: r.pts, last: r.close || T.darts.length === 3, bust: r.bust, note: r.note });
      if (r.close || T.darts.length === 3) {
        T.closed = true; closeTurn();
        if (r.win) { if (cfg.game === 'x01') { st.outs++; st.best = Math.max(st.best, T.sum); } T.win = true; S.pendingWin = r.win; win(r.win); }
        else S.says.push(r.bust ? { k: 'bust' } : { k: 'sum', n: T.sum, raw: T.darts.reduce((s, x) => s + value(x.d), 0) });
      }
    } else if (e.t === 'n') {
      if (S.legWin) { const setDone = S.setWin; S.setWin = false; if (setDone) S.players.forEach((p) => { p.legs = 0; }); newLeg(); S.says.push({ k: 'turn', p: S.cur, start: true }); continue; }
      const T = S.turn; if (!T.closed) { T.closed = true; T.early = true; closeTurn(); }
      const r = G.endTurn(S.L, T.player, T.darts, ctx());
      if (r.note) S.says.push({ k: 'note', p: T.player, note: r.note });
      if (r.win) { win(r.win); continue; }
      // další hráč; vyřazené přeskočí
      let guard = 0; do { const pos = S.order.indexOf(S.cur) + 1; if (pos >= N) { S.cur = S.order[0]; S.round++; } else S.cur = S.order[pos]; } while (G.skip?.(S.L, S.cur) && ++guard <= N);
      beginTurn(); S.says.push({ k: 'turn', p: S.cur });
    }
  }
  S.G = G; S.ctx = ctx(); S.dartsLeft = S.turn.closed ? 0 : 3 - S.turn.darts.length;
  S.waiting = S.turn.closed || !!S.legWin; // čeká se na vyndání šipek / dalšího hráče
  S.view = S.players.map((_, i) => ({ main: G.main(S.L, i, S.ctx), sub: G.sub(S.L, i, S.ctx) }));
  S.route = !S.waiting && G.route ? G.route(S.L, S.cur, S.ctx, S.dartsLeft) : null;
  S.target = S.waiting ? null : G.aim(S.L, S.cur, S.ctx);
  return S;
}

export const addDart = (m, d, extra = {}) => { m.log.push({ t: 'd', d: { n: d.n, m: d.m }, ...extra }); return m; };
export const next = (m) => { m.log.push({ t: 'n' }); return m; };
/** Zpět: ubere poslední šipku (i přes hranici kola). */
export function undo(m) { while (m.log.length && m.log[m.log.length - 1].t === 'n') m.log.pop(); m.log.pop(); return m; }
export function editDart(m, index, d) { const e = m.log[index]; if (e?.t === 'd') { m.log[index] = { t: 'd', d: { n: d.n, m: d.m }, fixed: true, ...(e.i ? { i: e.i, s: e.s } : {}), ...(e.hand ? { hand: 1 } : {}), ...(e.d.n === d.n && e.d.m === d.m ? { ...(e.x !== undefined ? { x: e.x, y: e.y } : {}), ...(e.auto ? { auto: e.auto } : {}), ...(e.was ? { was: e.was } : {}) } : e.auto || e.was ? { was: e.was || label(e.d) } : {}) }; } return m; }
/** Jak kamera četla: n = šipky hozené před kamerou, ok = zapsané bez opravy. side = jen moje šipky v online zápase. */
export function reading(log, side) {
  let n = 0, ok = 0; for (const e of log) if (e.t === 'd' && (side === undefined || e.s === side) && (e.auto || e.was || e.hand)) { n++; if (e.auto && !e.was && e.how !== 'lost') ok++; }
  return { n, ok };
}

export const avg3 = (s) => (s.darts ? (s.pts / s.darts) * 3 : 0);
export const first9 = (s) => (s.firstN ? (s.first / s.firstN) * 3 : 0);
export const mpr = (s) => (s.darts ? (s.marks / s.darts) * 3 : 0);
export const outPct = (s) => (s.tries ? (s.outs / s.tries) * 100 : 0);

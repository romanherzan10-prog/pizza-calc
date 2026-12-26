// Zápas na dvou telefonech. Hostitel (h) drží platný záznam hry, host (g) posílá své tahy a hned je
// vidí u sebe; hostitel je potvrdí nebo zahodí. Zprávy se smí ztratit, zdvojit i předběhnout.
// Celý stav (N) je obyčejný objekt, ukládá se do telefonu a po znovunačtení stránky se naváže.
import { addDart, editDart, newMatch, replay, undo } from './engine.js';
import { GAMES, defaults } from './games.js';

const rid = () => Math.random().toString(36).slice(2, 9);
const lastDart = (log) => log.findLast((e) => e.t === 'd');
export const openRoom = (role, code, me, offer = null) => ({ role, code, id: rid(), me, offer, peerId: null, peer: null, m: null, ep: 0, rev: 0, ack: 0, q: 0, pend: [] });

/** Nastavení zápasu z pozvánky a obou hráčů. Stejná barva letek se hostovi změní, bezejmenní se očíslují. */
export function makeCfg(o, h, g) {
  const color = g.color === h.color ? (h.color + 1) % 8 : g.color, p = (q, side, i) => ({ side, name: q.plain ? `Hráč ${i}` : q.name, color: q.color, ...(q.plain ? { plain: true } : {}) });
  return { game: o.game, o: o.o, legs: o.legs, sets: o.sets, players: [p(h, 'h', 1), p({ ...g, color }, 'g', 2)] };
}

/* Co přijde z druhého telefonu, se pustí dál jen ve známém tvaru. */
const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : lo), id = (v) => (typeof v === 'string' && /^[a-z0-9]{1,12}$/.test(v) ? v : ''), coord = (v) => (Number.isFinite(v) ? Math.max(-3, Math.min(3, v)) : undefined);
const LABEL = /^(BULL|25|0|[TD]?([1-9]|1\d|20))$/;
const cleanDart = (d) => { const n = d?.n === 25 ? 25 : int(d?.n, 0, 20); return { n, m: n ? int(d?.m, 1, n === 25 ? 2 : 3) : 0 }; };
const cleanXY = (e) => ({ ...(coord(e?.x) !== undefined && coord(e?.y) !== undefined ? { x: coord(e.x), y: coord(e.y) } : {}), ...(e?.auto ? { auto: 1 } : {}), ...(e?.hand ? { hand: 1 } : {}), ...(['fall', 'fill', 'lost'].includes(e?.how) ? { how: e.how } : {}), ...(Array.isArray(e?.alt) && e.alt.length ? { alt: e.alt.filter((a) => LABEL.test(a)).slice(0, 2) } : {}) });
const cleanEntry = (e) => ({ t: e?.t === 'n' ? 'n' : 'd', ...(e?.t === 'n' ? {} : { d: cleanDart(e?.d), ...cleanXY(e), ...(e?.fixed ? { fixed: true } : {}), ...(LABEL.test(e?.was) ? { was: e.was } : {}) }), i: id(e?.i), s: e?.s === 'h' ? 'h' : 'g' });
const cleanMe = (p) => ({ name: String(p?.name || 'Hráč').slice(0, 16), color: int(p?.color, 0, 7), ...(p?.plain ? { plain: true } : {}) });
function cleanRules(o) {
  if (!Object.hasOwn(GAMES, o?.game)) throw new Error('neznámá hra'); const out = defaults(o.game);
  for (const q of GAMES[o.game].options) if (q.values.some(([v]) => v === o.o?.[q.id])) out[q.id] = o.o[q.id];
  return { game: o.game, o: out, legs: int(o.legs, 1, 9), sets: int(o.sets, 1, 9) };
}
function cleanMatch(m) {
  const pl = m.cfg.players.slice(0, 2).map((p) => ({ side: p.side === 'h' ? 'h' : 'g', ...cleanMe(p) })); if (pl.length !== 2 || pl[0].side === pl[1].side) throw new Error('špatní hráči');
  return { cfg: { ...cleanRules(m.cfg), players: pl, seed: int(m.cfg.seed, 1, 1e7) }, at: int(m.at, 1, 1e14), log: m.log.slice(0, 5000).map(cleanEntry) };
}
const cleanOp = (o) => ({ t: String(o.t), i: id(o.i), a: id(o.a), r: id(o.r), q: int(o.q, 0, 1e9), at: o.at, ...(o.d ? { d: cleanDart(o.d) } : {}), x: cleanXY(o.x) });

/** Je skóre kola hotové? Tři šipky (nebo přehoz či zavření) a žádná nečeká na potvrzení. Dřív soupeř nesmí házet. */
export const complete = (S) => S.waiting && !S.turn.darts.some(open);
/** Šipka, u které se ještě čeká na odpověď hráče. */
export const open = (e) => !!e.alt?.length || e.how === 'lost';

/** Provede tah v záznamu, když je pro danou stranu platný. */
export function applyOp(m, op, side) {
  const { log } = m;
  if (op.t === 'u') { const e = lastDart(log); if (!e || e.i !== op.r || e.s !== side) return false; undo(m); return true; }
  if (op.t === 'e') { const k = log.findIndex((e) => e.i === op.r); if (k < 0 || log[k].t !== 'd' || log[k].s !== side) return false; editDart(m, k, op.d); return true; }
  if (log.some((e) => e.i === op.i)) return false;
  const S = replay(m), mine = m.cfg.players[S.cur].side === side; if (S.over) return false;
  if (op.t === 'd') { if (!mine || S.waiting) return false; addDart(m, op.d, { ...op.x, i: op.i, s: side }); return true; }
  if (op.t === 'n') { if (!complete(S)) return false; if (!(mine || S.legWin) || (log.at(-1)?.i || '') !== op.a) return false; log.push({ t: 'n', i: op.i, s: side }); return true; }
  return false;
}
const copy = (m) => ({ cfg: m.cfg, at: m.at, log: [...m.log] });

export class Session {
  /** on(co): offer, start, change, peer, busy, bye */
  constructor(N, send, on, now = Date.now) { this.N = N; this.tx = (o) => send({ ...o, f: N.id }); this.on = on; this.now = now; this.seen = 0; this.alive = false; this.t = {}; this.early = new Map(); this.gap = false; if (N.role === 'h') N.ep = Math.max(now(), N.ep + 1); }
  get side() { return this.N.role; }
  every(k, ms) { const n = this.now(); if (n - (this.t[k] || 0) < ms) return false; this.t[k] = n; return true; }

  /** Stav hry, jak ho má telefon ukázat: potvrzený záznam a na něm vlastní nepotvrzené tahy. */
  view() { const { N } = this; if (!N.m) return null; const m = copy(N.m); for (const o of N.pend) if (o.t !== 'again' && o.at === m.at) applyOp(m, o, 'g'); return m; }

  /** Vlastní tah. Vrátí false, když teď nejde. */
  act(op) {
    const { N } = this, v = this.view(); if (!v) return false;
    op = { ...op, i: rid(), a: v.log.at(-1)?.i || '' };
    if (op.t === 'again') { if (!replay(v).over) return false; } else if (!applyOp(v, op, N.role)) return false;
    if (N.role === 'h') this.host(op, 'h'); else { N.pend.push({ ...op, q: ++N.q, at: v.at }); this.push(); }
    return true;
  }
  host(op, side) {
    const { N } = this;
    if (op.t === 'again') { if (!replay(N.m).over) return false; const c = N.m.cfg; this.begin({ ...c, players: [...c.players].reverse() }); return true; }
    const was = N.m.log; N.m = copy(N.m); if (!applyOp(N.m, op, side)) return false;
    N.rev++; this.changes(was); return true;
  }
  begin(cfg) { const { N } = this, at = Math.max(this.now(), (N.m?.at || 0) + 1); N.m = { ...newMatch({ ...cfg, seed: 1 + (at % 1e6) }), at }; this.t = {}; N.rev++; this.full(); this.on('start'); }
  full() { const { N } = this; this.tx({ k: 'full', to: N.peerId, ep: N.ep, rev: N.rev, ack: N.ack, me: N.me, m: N.m }); }
  changes(was) { const { N } = this, l = N.m.log, set = []; l.forEach((e, i) => { if (e !== was[i]) set.push([i, e]); }); this.tx({ k: 'ch', to: N.peerId, ep: N.ep, base: N.rev - 1, rev: N.rev, ack: N.ack, len: l.length, set }); }
  push() { const { N } = this; if (N.pend.length) { this.t.push = this.now(); this.tx({ k: 'op', ops: N.pend }); } }

  join(me) { const { N } = this; N.me = me; N.joined = true; this.t.join = this.now(); this.tx({ k: 'join', me }); }
  bye() { this.tx({ k: 'bye' }); }

  tick() {
    const { N } = this, alive = !!this.seen && this.now() - this.seen < 17000;
    if (alive !== this.alive) { this.alive = alive; this.on('peer'); }
    if (N.role === 'g' && !N.m) { if (this.every('join', 2500)) this.tx(N.joined ? { k: 'join', me: N.me } : { k: 'look' }); return; }
    if (N.role === 'g' && N.pend.length && this.every('push', 2000)) this.push();
    if (this.gap) this.sync();
    if (this.every('hb', 5000)) this.tx({ k: 'hb', ep: N.ep, rev: N.rev });
  }

  recv(x) {
    const { N } = this; if (!x || x.f === N.id || (x.to && x.to !== N.id)) return;
    if (N.role === 'h') this.asHost(x); else this.asGuest(x);
  }
  heard() { this.seen = this.now(); if (!this.alive) { this.alive = true; this.on('peer'); } }

  asHost(x) {
    const { N } = this, taken = N.peerId && N.peerId !== x.f, live = this.seen && this.now() - this.seen < 30000;
    if (x.k === 'look' || x.k === 'join') {
      if (taken && live) return this.tx({ k: 'busy', to: x.f });
      if (x.k === 'look') return this.tx({ k: 'offer', to: x.f, offer: N.offer, me: N.me });
      const other = N.peerId !== x.f; if (other) { N.peerId = x.f; N.ack = 0; }
      N.peer = cleanMe(x.me); this.heard();
      if (!N.m) return this.begin(makeCfg(N.offer, N.me, N.peer));
      if (other) { const c = N.m.cfg; N.m = { ...N.m, cfg: { ...c, players: c.players.map((p) => (p.side === 'g' && !N.peer.plain ? { ...p, name: N.peer.name, plain: undefined } : p)) } }; N.rev++; this.on('change'); }
      return this.full();
    }
    if (taken || !N.peerId) { if (taken && x.k !== 'bye') this.tx({ k: 'busy', to: x.f }); return; }
    if (x.k === 'bye') { this.seen = 0; this.alive = false; return this.on('bye'); }
    this.heard();
    if (x.k === 'sync') return this.full();
    if (x.k === 'op') {
      let same = true, done = '';
      for (const o of x.ops.map(cleanOp)) { if (o.q <= N.ack) continue; N.ack = o.q; if (o.at === N.m.at && this.host(o, 'g')) { same = false; if (o.t !== 'again') done = 'change'; } }
      if (same) this.tx({ k: 'ch', to: N.peerId, ep: N.ep, base: N.rev, rev: N.rev, ack: N.ack, len: N.m.log.length, set: [] });
      if (done) this.on(done);
    }
  }

  asGuest(x) {
    const { N } = this; if (N.peerId && x.f !== N.peerId) return;
    if (x.k === 'busy') return this.on('busy');
    if (x.k === 'offer') { N.peer = cleanMe(x.me); N.offer = cleanRules(x.offer); this.heard(); return this.on('offer'); }
    if (x.k === 'bye') { this.seen = 0; this.alive = false; return this.on('bye'); }
    if (x.k === 'full') {
      if (!N.joined || (x.ep === N.ep && x.rev < N.rev) || x.ep < N.ep) return;
      const m = cleanMatch(x.m), fresh = !N.m || N.m.at !== m.at; N.peerId = x.f; N.peer = cleanMe(x.me); N.m = m; N.ep = x.ep; N.rev = x.rev; this.acked(x.ack); this.early.clear(); this.gap = false; this.heard(); return this.on(fresh ? 'start' : 'change');
    }
    if (!N.m) return; this.heard();
    if (x.k === 'hb') { if (x.ep !== N.ep || x.rev !== N.rev) this.sync(); return; }
    if (x.k === 'ch') {
      if (x.ep > N.ep) return this.sync(); if (x.ep < N.ep || x.rev < N.rev) return; if (x.base !== N.rev) { if (x.rev > N.rev) { if (x.rev > x.base) this.early.set(x.base, x); this.gap = true; } return; }
      if (x.rev !== N.rev) { const l = N.m.log.slice(0, x.len); for (const [i, e] of x.set) if (i >= 0 && i < x.len) l[i] = cleanEntry(e); if (l.length !== x.len || l.includes(undefined)) return this.sync(); N.m = { ...N.m, log: l }; N.rev = x.rev; }
      this.acked(x.ack); const nx = this.early.get(N.rev); for (const b of this.early.keys()) if (b <= N.rev) this.early.delete(b); this.gap = this.early.size > 0; if (nx && nx.rev > N.rev) return this.asGuest(nx);
      this.on('change');
    }
  }
  acked(q) { this.N.pend = this.N.pend.filter((o) => o.q > q); }
  sync() { this.gap = true; if (this.every('sync', 700)) this.tx({ k: 'sync' }); }
}

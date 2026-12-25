// Pravidla her. Každá hra je sada čistých funkcí nad stavem jednoho legu.
//   start(ctx)            → { p: [stav hráče…] }
//   dart(L, i, d, ctx)    → { pts, bust, close, win, note }  (mění L)
//   endTurn(L, i, T, ctx) → { win, note }                    (po ukončení kola hráče)
//   main/sub(L, i, ctx)   → co svítí velkým písmem / pod ním
//   aim(L, i, ctx)        → kam mířit (nápověda i soupeř)
import { dart, label, value } from './board.js';
import { aimX01, route } from './checkout.js';

const best = (arr, sign = 1) => { const m = Math.max(...arr.map((v) => v * sign)); return arr.map((v, i) => (v * sign === m ? i : -1)).filter((i) => i >= 0); };
const lastOfRound = (i, ctx) => ctx.order[ctx.order.length - 1] === i;
const roundsDone = (i, ctx, n) => n > 0 && lastOfRound(i, ctx) && ctx.round >= n;
const shuffled = (list, seed) => { const a = list.slice(); let s = seed || 1; for (let i = a.length - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const OUT = [['any', 'Volné'], ['double', 'Double'], ['master', 'Master']];

export const GAMES = {
  x01: {
    name: 'X01', tag: '301 až 1001', about: 'Odečítáš do nuly. Kdo první přesně zavře, bere leg.', legs: true, sets: true,
    options: [
      { id: 'start', name: 'Začátek', def: 501, values: [301, 401, 501, 601, 701, 801, 901, 1001].map((v) => [v, String(v)]) },
      { id: 'in', name: 'Otevření', def: 'any', values: OUT },
      { id: 'out', name: 'Zavření', def: 'double', values: OUT },
      { id: 'bull', name: 'Střed', def: 'split', values: [['split', '25 / 50'], ['fat', 'Vždy 50']] },
      { id: 'rounds', name: 'Limit kol', def: 0, values: [[0, 'Bez limitu'], [10, '10'], [15, '15'], [20, '20']] },
    ],
    start: (c) => ({ p: c.players.map(() => ({ left: c.o.start, open: c.o.in === 'any', turn: c.o.start, wasOpen: c.o.in === 'any' })) }),
    dart(L, i, d, c) {
      const q = L.p[i];
      if (c.t.length === 0) { q.turn = q.left; q.wasOpen = q.open; }
      const dbl = d.m === 2, mst = dbl || d.m === 3;
      if (!q.open) { if (c.o.in === 'double' ? dbl : mst) q.open = true; else return { pts: 0 }; }
      const v = value(d), left = q.left - v, ok = c.o.out === 'any' || (c.o.out === 'double' ? dbl : mst);
      if (left < 0 || (left === 0 && !ok) || (left === 1 && c.o.out !== 'any')) { q.left = q.turn; q.open = q.wasOpen; return { pts: 0, bust: true, close: true }; }
      q.left = left;
      return left === 0 ? { pts: v, win: [i], close: true } : { pts: v };
    },
    endTurn(L, i, T, c) { return roundsDone(i, c, c.o.rounds) ? { win: best(L.p.map((q) => q.left), -1) } : {}; },
    main: (L, i) => L.p[i].left,
    sub: (L, i, c) => (!L.p[i].open ? (c.o.in === 'double' ? 'Otevři doublem' : 'Otevři doublem nebo triplem') : ''),
    route: (L, i, c, n) => (L.p[i].open ? route(L.p[i].left, n, c.o.out, c.o.bull === 'fat') : null),
    aim(L, i, c) {
      if (!L.p[i].open) return dart(20, 2);
      return aimX01(L.p[i].left, 3 - c.t.length, c.o.out, c.o.bull === 'fat');
    },
  },

  cricket: {
    name: 'Cricket', tag: '15 až 20 a střed', about: 'Každé číslo zavři třemi zásahy. Na zavřených sbíráš body, dokud je nezavře i soupeř.', legs: true,
    options: [
      { id: 'mode', name: 'Bodování', def: 'std', values: [['std', 'Klasika'], ['cut', 'Cut-throat'], ['none', 'Bez bodů']] },
      { id: 'rounds', name: 'Limit kol', def: 20, values: [[0, 'Bez limitu'], [15, '15'], [20, '20']] },
    ],
    nums: [20, 19, 18, 17, 16, 15, 25],
    start: (c) => ({ p: c.players.map(() => ({ m: { 20: 0, 19: 0, 18: 0, 17: 0, 16: 0, 15: 0, 25: 0 }, pts: 0, marks: 0 })) }),
    dart(L, i, d, c) {
      const q = L.p[i]; if (!(d.n in q.m)) return { pts: 0, marks: 0 };
      const need = 3 - q.m[d.n], used = Math.min(need, d.m), extra = d.m - used, others = L.p.filter((_, j) => j !== i), wasOpen = q.m[d.n] < 3;
      q.m[d.n] += used; let marks = used, pts = 0;
      const live = others.some((o) => o.m[d.n] < 3);
      if (extra && live && c.o.mode !== 'none') {
        pts = extra * d.n; marks += extra;
        if (c.o.mode === 'std') q.pts += pts; else others.forEach((o) => { if (o.m[d.n] < 3) o.pts += pts; });
      }
      q.marks += marks;
      const note = wasOpen && q.m[d.n] === 3 ? { closed: d.n } : undefined;
      if (this.nums.every((n) => q.m[n] === 3)) {
        const lead = c.o.mode === 'none' || others.every((o) => (c.o.mode === 'std' ? q.pts >= o.pts : q.pts <= o.pts));
        if (lead) return { pts, marks, win: [i], close: true, note };
      }
      return { pts, marks, note };
    },
    endTurn(L, i, T, c) {
      if (!roundsDone(i, c, c.o.rounds)) return {};
      const closed = (q) => this.nums.reduce((s, n) => s + q.m[n], 0);
      const sc = L.p.map((q) => (c.o.mode === 'std' ? q.pts : c.o.mode === 'cut' ? -q.pts : 0) * 100 + closed(q));
      return { win: best(sc) };
    },
    main: (L, i, c) => (c.o.mode === 'none' ? Object.values(L.p[i].m).reduce((a, b) => a + b, 0) : L.p[i].pts),
    sub: () => '',
    aim(L, i, c) {
      const q = L.p[i], open = this.nums.find((n) => q.m[n] < 3), lead = L.p.every((o, j) => j === i || q.pts >= o.pts);
      const hot = c.o.mode !== 'none' && !lead && this.nums.find((n) => q.m[n] === 3 && L.p.some((o, j) => j !== i && o.m[n] < 3));
      const n = (c.o.mode === 'std' && hot) || open || hot || 20;
      return n === 25 ? dart(25, 2) : dart(n, 3);
    },
  },

  countup: {
    name: 'Count Up', tag: 'nejvíc bodů', about: 'Osm kol, sčítají se všechny body. Ideální na rozházení.',
    options: [{ id: 'rounds', name: 'Počet kol', def: 8, values: [[5, '5'], [8, '8'], [10, '10'], [20, '20']] }, { id: 'bull', name: 'Střed', def: 'split', values: [['split', '25 / 50'], ['fat', 'Vždy 50']] }],
    start: (c) => ({ p: c.players.map(() => ({ pts: 0 })) }),
    dart(L, i, d) { L.p[i].pts += value(d); return { pts: value(d) }; },
    endTurn(L, i, T, c) { return roundsDone(i, c, c.o.rounds) ? { win: best(L.p.map((q) => q.pts)) } : {}; },
    main: (L, i) => L.p[i].pts, sub: () => '', aim: () => dart(20, 3),
  },

  clock: {
    name: 'Hodiny', tag: '1 až 20 a střed', about: 'Tref popořadě jedničku až dvacítku a nakonec střed. Kdo první oběhne, vyhrál.', legs: true,
    options: [
      { id: 'hit', name: 'Platí', def: 'any', values: [['any', 'Cokoli'], ['double', 'Jen double'], ['triple', 'Jen triple']] },
      { id: 'skip', name: 'Násobky posouvají', def: 'no', values: [['no', 'Ne'], ['yes', 'Ano']] },
    ],
    start: (c) => ({ p: c.players.map(() => ({ at: 1 })) }),
    dart(L, i, d, c) {
      const q = L.p[i], bull = q.at === 21;
      if (d.n !== (bull ? 25 : q.at)) return { pts: 0 };
      if (!bull && ((c.o.hit === 'double' && d.m !== 2) || (c.o.hit === 'triple' && d.m !== 3))) return { pts: 0 };
      if (bull) { q.at = 22; return { pts: 1, win: [i], close: true }; }
      q.at = Math.min(21, q.at + (c.o.skip === 'yes' && c.o.hit === 'any' ? d.m : 1));
      return { pts: 1 };
    },
    endTurn: () => ({}),
    main: (L, i) => (L.p[i].at > 21 ? 'Hotovo' : L.p[i].at === 21 ? 'Střed' : L.p[i].at), sub: (L, i) => (L.p[i].at > 21 ? '' : `Zbývá ${22 - L.p[i].at}`),
    aim(L, i, c) { const n = L.p[i].at; return n >= 21 ? dart(25, 2) : dart(n, c.o.hit === 'double' ? 2 : c.o.hit === 'triple' ? 3 : 1); },
  },

  shanghai: {
    name: 'Shanghai', tag: 'jedno číslo na kolo', about: 'V každém kole platí jen jedno číslo. Single, double i triple v jednom kole znamená okamžitou výhru.',
    options: [{ id: 'rounds', name: 'Čísla', def: 7, values: [[7, '1 až 7'], [10, '1 až 10'], [20, '1 až 20']] }],
    start: (c) => ({ p: c.players.map(() => ({ pts: 0, ms: [] })) }),
    dart(L, i, d, c) {
      const q = L.p[i]; if (!c.t.length) q.ms = [];
      if (d.n !== c.round) return { pts: 0 };
      q.pts += value(d); q.ms.push(d.m);
      return new Set(q.ms).size === 3 ? { pts: value(d), win: [i], close: true, note: { shanghai: true } } : { pts: value(d) };
    },
    endTurn(L, i, T, c) { return roundsDone(i, c, c.o.rounds) ? { win: best(L.p.map((q) => q.pts)) } : {}; },
    main: (L, i) => L.p[i].pts, sub: (L, i, c) => `Hází se ${Math.min(c.round, c.o.rounds)}`, aim: (L, i, c) => dart(Math.min(20, c.round), 3),
  },

  killer: {
    name: 'Killer', tag: '2 a víc hráčů', about: 'Každý má své číslo. Trefou svého pole se staneš killerem a bereš životy ostatním.', min: 2,
    options: [
      { id: 'hit', name: 'Platí', def: 'double', values: [['double', 'Double'], ['triple', 'Triple'], ['any', 'Cokoli']] },
      { id: 'lives', name: 'Životy', def: 3, values: [[3, '3'], [5, '5'], [7, '7']] },
    ],
    start: (c) => { const nums = shuffled(Array.from({ length: 20 }, (_, k) => k + 1), c.seed + c.leg); return { p: c.players.map((_, i) => ({ num: nums[i], lives: c.o.lives, killer: false })) }; },
    ok: (d, c) => c.o.hit === 'any' || d.m === (c.o.hit === 'double' ? 2 : 3),
    dart(L, i, d, c) {
      const q = L.p[i]; if (!this.ok(d, c)) return { pts: 0 };
      const j = L.p.findIndex((o) => o.num === d.n && o.lives > 0); if (j < 0) return { pts: 0 };
      if (!q.killer) { if (j === i) { q.killer = true; return { pts: 1, note: { killer: true } }; } return { pts: 0 }; }
      const o = L.p[j]; o.lives--;
      const alive = L.p.map((x, k) => (x.lives > 0 ? k : -1)).filter((k) => k >= 0), note = { life: j, out: o.lives === 0 };
      if (alive.length <= 1) return { pts: 1, win: alive, close: true, note };
      return { pts: 1, note, close: q.lives === 0 };
    },
    endTurn: () => ({}),
    skip: (L, i) => L.p[i].lives <= 0,
    main: (L, i) => L.p[i].num, sub: (L, i) => (L.p[i].lives <= 0 ? 'Vyřazen' : '●'.repeat(L.p[i].lives) + (L.p[i].killer ? '  killer' : '')),
    aim(L, i, c) {
      const m = c.o.hit === 'triple' ? 3 : c.o.hit === 'double' ? 2 : 1, q = L.p[i];
      if (!q.killer) return dart(q.num, m);
      const o = L.p.filter((x, k) => k !== i && x.lives > 0).sort((a, b) => b.killer - a.killer || b.lives - a.lives)[0];
      return dart(o ? o.num : q.num, m);
    },
  },

  halve: {
    name: 'Půlení', tag: 'mineš = polovina', about: 'Každé kolo má svůj cíl. Když ho ani jednou netrefíš, tvoje body se půlí.',
    options: [{ id: 'set', name: 'Cíle', def: 'halve', values: [['halve', 'Půlení (9 kol)'], ['bermuda', 'Bermudy (13 kol)']] }],
    lists: { halve: [15, 16, 'D', 17, 18, 'T', 19, 20, 'B'], bermuda: [12, 13, 14, 'D', 15, 16, 17, 'T', 18, 19, 20, 'B', 'BB'] },
    tname: (t) => (t === 'D' ? 'libovolný double' : t === 'T' ? 'libovolný triple' : t === 'B' ? 'střed' : t === 'BB' ? 'vnitřní střed' : String(t)),
    target(c) { const l = this.lists[c.o.set]; return l[Math.min(l.length, c.round) - 1]; },
    start: (c) => ({ p: c.players.map(() => ({ pts: 40, hit: false })) }),
    dart(L, i, d, c) {
      const q = L.p[i], t = this.target(c); if (!c.t.length) q.hit = false;
      const ok = t === 'D' ? d.m === 2 : t === 'T' ? d.m === 3 : t === 'B' ? d.n === 25 : t === 'BB' ? d.n === 25 && d.m === 2 : d.n === t;
      if (!ok || !d.n) return { pts: 0 };
      q.hit = true; q.pts += value(d); return { pts: value(d) };
    },
    endTurn(L, i, T, c) {
      const q = L.p[i]; let note; if (!q.hit || !T.length) { q.pts = Math.floor(q.pts / 2); note = { halved: true }; } q.hit = false;
      return roundsDone(i, c, this.lists[c.o.set].length) ? { win: best(L.p.map((x) => x.pts)), note } : { note };
    },
    main: (L, i) => L.p[i].pts, sub(L, i, c) { return 'Cíl: ' + this.tname(this.target(c)); },
    aim(L, i, c) { const t = this.target(c); return t === 'D' ? dart(20, 2) : t === 'T' ? dart(20, 3) : t === 'B' || t === 'BB' ? dart(25, 2) : dart(t, 3); },
  },

  gotcha: {
    name: 'Vyhazovačka', tag: 'přesně 301', about: 'Od nuly přesně na cíl. Když doběhneš soupeře na stejné skóre, padá na nulu.', min: 2,
    options: [{ id: 'goal', name: 'Cíl', def: 301, values: [[201, '201'], [301, '301'], [501, '501']] }],
    start: (c) => ({ p: c.players.map(() => ({ pts: 0, turn: 0 })) }),
    dart(L, i, d, c) {
      const q = L.p[i]; if (!c.t.length) q.turn = q.pts;
      const v = value(d); if (q.pts + v > c.o.goal) { q.pts = q.turn; return { pts: 0, bust: true, close: true }; }
      q.pts += v; if (q.pts === c.o.goal) return { pts: v, win: [i], close: true };
      let note; if (v) L.p.forEach((o, j) => { if (j !== i && o.pts === q.pts) { o.pts = 0; note = { knocked: j }; } });
      return { pts: v, note };
    },
    endTurn: () => ({}),
    main: (L, i) => L.p[i].pts, sub: (L, i, c) => `Zbývá ${c.o.goal - L.p[i].pts}`, aim: (L, i, c) => aimX01(c.o.goal - L.p[i].pts, 3 - c.t.length, 'any'),
  },

  baseball: {
    name: 'Baseball', tag: '9 směn', about: 'V první směně jdeš na jedničku, v deváté na devítku. Single 1 doběh, double 2, triple 3. Při shodě se prodlužuje.',
    options: [{ id: 'rounds', name: 'Směny', def: 9, values: [[5, '5'], [9, '9']] }],
    start: (c) => ({ p: c.players.map(() => ({ pts: 0 })) }),
    dart(L, i, d, c) { if (d.n !== ((c.round - 1) % 20) + 1) return { pts: 0 }; L.p[i].pts += d.m; return { pts: d.m }; },
    endTurn(L, i, T, c) { if (!roundsDone(i, c, c.o.rounds)) return {}; const w = best(L.p.map((q) => q.pts)); return w.length > 1 && L.p.length > 1 && c.round < 20 ? {} : { win: w }; },
    main: (L, i) => L.p[i].pts, sub: (L, i, c) => `${c.round}. směna: hází se ${((c.round - 1) % 20) + 1}`, aim: (L, i, c) => dart(((c.round - 1) % 20) + 1, 3),
  },

  bobs27: {
    name: 'Bob’s 27', tag: 'trénink doublů', about: 'Začínáš na 27. Každý trefený double přičte svou hodnotu, kolo bez zásahu ji odečte. Pod nulou končíš.',
    options: [],
    start: (c) => ({ p: c.players.map(() => ({ pts: 27, hits: 0, out: false })) }),
    num: (r) => (r > 20 ? 25 : r),
    dart(L, i, d, c) { const q = L.p[i], n = this.num(c.round); if (!c.t.length) q.hits = 0; if (d.n !== n || d.m !== 2) return { pts: 0 }; q.hits++; q.pts += n * 2; return { pts: n * 2 }; },
    endTurn(L, i, T, c) {
      const q = L.p[i], n = this.num(c.round); let note; if (!q.hits) { q.pts -= n * 2; note = { minus: n * 2 }; } q.hits = 0; if (q.pts < 0) q.out = true;
      if (L.p.every((x) => x.out)) return { win: L.p.length > 1 ? best(L.p.map((x) => x.pts)) : [], note };
      return roundsDone(i, { ...c, order: c.order.filter((k) => !L.p[k].out || k === i) }, 21) ? { win: best(L.p.map((x) => (x.out ? -1e6 : x.pts))), note } : { note };
    },
    skip: (L, i) => L.p[i].out,
    main: (L, i) => L.p[i].pts, sub(L, i, c) { return L.p[i].out ? 'Konec' : 'Cíl: ' + (c.round > 20 ? 'vnitřní střed' : 'D' + c.round); }, aim(L, i, c) { return dart(this.num(c.round), 2); },
  },

  finish: {
    name: 'Zavírání', tag: 'trénink checkoutů', about: 'Dostaneš zbytek a tři šipky na zavření. Každý zavřený je bod, deset pokusů.',
    options: [
      { id: 'level', name: 'Obtížnost', def: 'mid', values: [['easy', 'Do 60'], ['mid', '41 až 100'], ['hard', '80 až 170']] },
      { id: 'out', name: 'Zavření', def: 'double', values: OUT },
      { id: 'rounds', name: 'Pokusy', def: 10, values: [[5, '5'], [10, '10'], [20, '20']] },
    ],
    task(c) {
      const [a, b] = { easy: [10, 60], mid: [41, 100], hard: [80, 170] }[c.o.level], l = [];
      for (let v = a; v <= b; v++) if (route(v, 3, c.o.out)) l.push(v);
      return shuffled(l, c.seed + 7)[(c.round - 1) % l.length];
    },
    start(c) { return { p: c.players.map(() => ({ pts: 0, left: this.task({ ...c, round: 1 }) })) }; },
    dart(L, i, d, c) {
      const q = L.p[i]; if (!c.t.length) q.left = this.task(c);
      const left = q.left - value(d), ok = c.o.out === 'any' || d.m === 2 || (c.o.out === 'master' && d.m === 3);
      if (left < 0 || (left === 0 && !ok) || (left === 1 && c.o.out !== 'any')) return { pts: 0, bust: true, close: true };
      q.left = left; if (left) return { pts: value(d) };
      q.pts++; return { pts: value(d), close: true, note: { finished: true } };
    },
    endTurn(L, i, T, c) { L.p[i].left = this.task({ ...c, round: c.round + 1 }); return roundsDone(i, c, c.o.rounds) ? { win: best(L.p.map((q) => q.pts)) } : {}; },
    main: (L, i) => L.p[i].left, sub: (L, i, c) => `Zavřeno ${L.p[i].pts} z ${c.o.rounds}`,
    route: (L, i, c, n) => (L.p[i].left ? route(L.p[i].left, n, c.o.out) : null),
    aim(L, i, c) { return aimX01(L.p[i].left, 3 - c.t.length, c.o.out); },
  },

  free: {
    name: 'Volný trénink', tag: 'bez konce', about: 'Jen házíš. Aplikace zapisuje zásahy, průměr a rozptyl. Ukončíš, kdy chceš.',
    options: [{ id: 'bull', name: 'Střed', def: 'split', values: [['split', '25 / 50'], ['fat', 'Vždy 50']] }],
    start: (c) => ({ p: c.players.map(() => ({ pts: 0, n: 0 })) }),
    dart(L, i, d) { L.p[i].pts += value(d); L.p[i].n++; return { pts: value(d) }; },
    endTurn: () => ({}),
    main: (L, i) => (L.p[i].n ? ((L.p[i].pts / L.p[i].n) * 3).toFixed(1).replace('.', ',') : '0'), sub: (L, i) => `Průměr na tři šipky, ${L.p[i].n} šipek`, aim: () => dart(20, 3),
  },
};
export const GAME_ORDER = ['x01', 'cricket', 'countup', 'clock', 'shanghai', 'killer', 'halve', 'gotcha', 'baseball', 'bobs27', 'finish', 'free'];
export const defaults = (id) => Object.fromEntries(GAMES[id].options.map((o) => [o.id, o.def]));
export { label };

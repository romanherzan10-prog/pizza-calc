// Kontrola celé cesty obrazu na jednoduše nakresleném terči: kalibrace → šipka → vyndání → prázdný terč.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BOARDS, ORDER, hitAt, same } from '../js/board.js';
import { findBoard, rotateH } from '../js/calibrate.js';
import { apply, fromPoints, inverse, pose, project } from '../js/homography.js';
import { unpack } from '../js/tipnet.js';
import { unpackBoard } from '../js/boardnet.js';
import { Tracker, roiFor } from '../js/tracker.js';

const W = 960, H = 720, rad = BOARDS.soft155, mm = rad.mm;
const quad = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const HOM = fromPoints(quad, [[455, 70], [742, 352], [468, 640], [172, 372]]);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, noise = () => (rnd() + rnd() + rnd() - 1.5) * 5;

function scene(darts = [], extra = null) {
  const inv = inverse(HOM), P = pose(HOM, W / 2, H / 2, 0.8 * W), d = new Uint8ClampedArray(W * H * 4);
  const body = darts.map(([x, y, c]) => [0, 0.12, 0.13, 0.34, 0.35, 0.55, 0.56, 0.78].map((z) => project(P, x + z * 0.05, y + z * 0.04, z)).map((p) => [...p, c]));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = apply(inv, x, y), r = Math.hypot(u, v), h = hitAt(u, v, rad), i = (y * W + x) * 4, dark = ORDER.indexOf(h.n) % 2 === 0;
    let c = r > 1.25 ? [150, 145, 135] : r > 1 ? [24, 24, 26] : h.n === 25 ? (h.m === 2 ? [180, 30, 35] : [25, 110, 70]) : h.m === 1 ? (dark ? [26, 26, 28] : [215, 208, 190]) : dark ? [180, 30, 35] : [25, 110, 70];
    if (r < 1 && r > rad.bo) { const a = ((Math.atan2(u, v) * 57.2958 + 369) % 18), e = Math.min(a, 18 - a) / 57.2958; if (e * r < 0.004) c = [90, 90, 95]; }
    for (const p of body) for (let k = 0; k < 8; k += 2) {
      const [ax, ay, col] = p[k], [bx, by] = p[k + 1], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, t = ((x - ax) * dx + (y - ay) * dy) / L, q = Math.abs(-(x - ax) * dy + (y - ay) * dx) / L;
      if (t >= 0 && t <= L && q < [1.6, 4.8, 3, 24][k / 2]) c = [[250, 210, 40], [185, 185, 190], [240, 240, 240], col][k / 2];
    }
    if (extra) c = extra(x, y) || c;
    for (let k = 0; k < 3; k++) d[i + k] = c[k] + noise(); d[i + 3] = 255;
  }
  return d;
}
const cut = (d, r) => { const o = new Uint8ClampedArray(r.ow * r.oh * 4); for (let y = 0; y < r.oh; y++) for (let x = 0; x < r.ow; x++) { const s = ((r.y + y) * W + r.x + x) * 4; o.set(d.subarray(s, s + 4), (y * r.ow + x) * 4); } return o; };

const empty = scene();
const cal = findBoard({ data: empty, width: W, height: H });

test('kalibrace najde terč a 20 nahoře', () => {
  assert.ok(cal && cal.confidence > 0.6, 'jistota ' + cal?.confidence);
  let ok = 0, all = 0;
  for (let a = 0; a < 6.28; a += 0.05) for (const r of [0.03, 0.08, 0.3, 0.6, 0.8, 0.97]) { const [x, y] = apply(HOM, Math.sin(a) * r, Math.cos(a) * r), [u, v] = apply(inverse(cal.H), x, y); all++; ok += same(hitAt(u, v, cal.rad), hitAt(Math.sin(a) * r, Math.cos(a) * r, rad)) ? 1 : 0; }
  assert.ok(ok / all > 0.93, `shoda ${ok}/${all}`);
});
test('obraz bez terče nemá vysokou jistotu', () => {
  const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { const x = i % W, y = (i / W) | 0, v = 90 + 60 * Math.sin(x / 37) * Math.cos(y / 53) + (x % 140 < 5 || y % 90 < 4 ? 70 : 0); d.set([v + noise(), v, v * 0.8, 255], i * 4); }
  const r = findBoard({ data: d, width: W, height: H }); assert.ok(!r || r.confidence < 0.5, 'jistota ' + r?.confidence);
});
test('otočení o pole posune čísla', () => { const h = rotateH(cal.H, 1), [x, y] = apply(h, 0, 0.8), [u, v] = apply(inverse(cal.H), x, y); assert.equal(Math.abs(Math.round((Math.atan2(u, v) * 57.2958) / 18)), 1); });
test('šipka po šipce, ruka, vyndání a prázdný terč', () => {
  const net = unpack(JSON.parse(fs.readFileSync(new URL('../js/tipnet.json', import.meta.url)))), t = new Tracker(net), r = roiFor(cal.H, cal.rad, mm, W, H, { pxmm: 9 });
  t.setView({ H: r.H, rad: cal.rad, mm, w: r.ow, h: r.oh, cx: r.cx, cy: r.cy, f: r.f });
  const look = (...a) => { const s = [scene(...a), scene(...a)].map((d) => cut(d, r)); return t.look(s); };
  t.rebase([cut(empty, r), cut(scene(), r)]);
  assert.equal(look().type, 'none');
  const D = [[0.02, 0.59, [220, 40, 40]], [-0.5, -0.2, [40, 80, 220]], [0.45, -0.55, [250, 250, 250]]];
  for (let k = 1; k <= 3; k++) { const e = look(D.slice(0, k)); assert.equal(e.type, 'dart', `šipka ${k}: ${e.type}`); const [x, y] = D[k - 1]; assert.ok(Math.hypot(e.board[0] - x, e.board[1] - y) < 0.05, `šipka ${k} mimo o ${(Math.hypot(e.board[0] - x, e.board[1] - y) * mm).toFixed(1)} mm`); assert.ok(e.alt.some((a) => same(a.d, hitAt(x, y, rad)))); }
  assert.equal(look(D, (x, y) => (x > 430 && y > 200 && y < 420 ? [205, 160, 135] : null)).type, 'hand');
  assert.equal(look([D[0], D[2]]).type, 'out');
  const e = look(); assert.equal(e.type, 'empty');
  const p = look([D[1]]); assert.equal(p.type, 'dart'); assert.deepEqual(p.base, p.board);
  look(); t.shift([0.03, -0.02]); const q = look([D[1]]); // posun naučený z oprav: čtení se posune, syrová poloha zůstane
  assert.ok(Math.hypot(q.base[0] - p.base[0], q.base[1] - p.base[1]) < 0.01); assert.ok(Math.abs(q.board[0] - q.base[0] - 0.03) < 1e-9 && Math.abs(q.board[1] - q.base[1] + 0.02) < 1e-9);
});
test('doostření, posunutý terč a blikající displej šipku neschovají', () => {
  const net = unpack(JSON.parse(fs.readFileSync(new URL('../js/tipnet.json', import.meta.url)))), t = new Tracker(net), r = roiFor(cal.H, cal.rad, mm, W, H, { pxmm: 9 });
  t.setView({ H: r.H, rad: cal.rad, mm, w: r.ow, h: r.oh, cx: r.cx, cy: r.cy, f: r.f }); t.rebase([cut(empty, r), cut(scene(), r)]);
  // zvětšení o 0,4 %, posun o 1,5 px a lehké rozostření
  const shift = (d, k, dx, dy) => { const o = new Uint8ClampedArray(d.length).fill(255); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = Math.max(0, Math.min(W - 1.01, W / 2 + (x - W / 2) * k + dx)), v = Math.max(0, Math.min(H - 1.01, H / 2 + (y - H / 2) * k + dy)), a = u | 0, b = v | 0, p = u - a, q = v - b, i = (b * W + a) * 4, j = (y * W + x) * 4; for (let c = 0; c < 3; c++) o[j + c] = (d[i + c] * (1 - p) + d[i + 4 + c] * p) * (1 - q) + (d[i + W * 4 + c] * (1 - p) + d[i + W * 4 + 4 + c] * p) * q; } return o; };
  const D = [[0.02, 0.59, [220, 40, 40]], [-0.5, -0.2, [40, 80, 220]]], lamp = (x, y) => (y < 40 && x > 380 && x < 520 ? [255, 60, 40] : null); // displej nad terčem se rozsvítí
  const moves = [[1.004, 1.5, -1], [0.997, -1.2, 0.8]];
  for (let k = 1; k <= 2; k++) { const f = () => cut(shift(scene(D.slice(0, k), k === 1 ? lamp : null), ...moves[k - 1]), r), e = t.look([f(), f()]); assert.equal(e.type, 'dart', `šipka ${k}: ${e.type}`); const [x, y] = D[k - 1]; assert.ok(Math.hypot(e.board[0] - x, e.board[1] - y) < 0.05, `šipka ${k} mimo o ${(Math.hypot(e.board[0] - x, e.board[1] - y) * mm).toFixed(1)} mm`); }
});
test('ruka před terčem není šipka a obě sítě se na šipce shodnou', () => {
  const read = (f) => JSON.parse(fs.readFileSync(new URL(`../js/${f}`, import.meta.url))), t = new Tracker(unpack(read('tipnet.json'))), r = roiFor(cal.H, cal.rad, mm, W, H, { pxmm: 9 }); t.eye = unpackBoard(read('boardnet.json'));
  t.setView({ H: r.H, rad: cal.rad, mm, w: r.ow, h: r.oh, cx: r.cx, cy: r.cy, f: r.f }); t.rebase([cut(empty, r), cut(scene(), r)]);
  const look = (...a) => t.look([scene(...a), scene(...a)].map((d) => cut(d, r))), D = [[0.02, 0.59, [220, 40, 40]], [-0.5, -0.2, [40, 80, 220]]];
  const arm = (x, y) => { const u = Math.abs(y - 300 - (x - 560) * 0.3), v = x - 560; return v > -30 && u < (v < 0 ? 46 * Math.sqrt(1 - (v / 30) ** 2) : v < 110 ? 46 : 34) ? [205 - u, 150 - u, 125 - u] : null; }; // předloktí a dlaň přes pravou půlku terče
  assert.equal(look([], arm).type, 'hand');
  for (let k = 1; k <= 2; k++) { const e = look(D.slice(0, k)); assert.equal(e.type, 'dart', `šipka ${k}: ${e.type}`); assert.ok(Math.hypot(e.board[0] - D[k - 1][0], e.board[1] - D[k - 1][1]) < 0.05); }
  assert.equal(look(D, arm).type, 'hand'); assert.equal(look([D[1]]).type, 'out'); assert.equal(look().type, 'empty');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE, dartFor, fitDart, forget, ray, remember, sample } from '../js/learn.js';
import { pose, project } from '../js/homography.js';
import { doubtMiss } from '../js/tracker.js';
import { BOARDS, label } from '../js/board.js';

// kamera z boku: homografie terče spočítaná z polohy v prostoru
const f = 1300, th = 0.6, C = Math.cos(th), Z = Math.sin(th), D = 5, cx = 480, cy = 480;
const H = [f * C + cx * Z, 0, cx * D, cy * Z, -f, cy * D, Z, 0, D].map((v) => v / D), P = pose(H, cx, cy, f);
const at = (x, y, z) => project(P, x, y, z), rnd = ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5))(77);

test('paprsek z kamery prochází bodem, který se do obrazu promítl', () => {
  const r = ray(P, ...at(0.3, -0.2, 0.6)), k = (0.6 - r[2]) / r[5];
  assert.ok(Math.abs(r[0] + k * r[3] - 0.3) < 1e-3 && Math.abs(r[1] + k * r[4] + 0.2) < 1e-3);
});

test('z devíti hodů pozná délku a sklon šipek, i když je jeden hod špatně', () => {
  const A = [0.07, -0.12, 0.62], l = [];
  for (let i = 0; i < 9; i++) { const x = Math.cos(i * 2) * 0.6, y = Math.sin(i * 2.3) * 0.6; l.push(sample(P, [x, y], at(x + A[0] + rnd() * 0.06, y + A[1] + rnd() * 0.06, A[2]))); }
  l.push(sample(P, [0.2, 0.2], at(0.9, -0.5, 0.3)));
  // hloubku podél pohledu jedna kamera nezměří, musí sedět to, co je v obraze
  const far = (m, x, y) => Math.hypot(...at(x + A[0], y + A[1], A[2]).map((v, i) => v - at(x + m[0], y + m[1], m[2])[i])), m = fitDart(l);
  for (const [x, y] of [[0, 0], [0.7, 0.3], [-0.5, -0.6]]) assert.ok(far(m, x, y) < 0.35 * far(BASE, x, y), `${far(m, x, y)} místo ${far(BASE, x, y)}`); assert.ok(m[3] < BASE[3]);
});

test('bez hodů platí obvyklá šipka, hráč má vlastní až od tří hodů', () => {
  assert.deepEqual(dartFor({}, 1), BASE); const store = {}, s = sample(P, [0.1, 0.1], at(0.1, 0.1, 0.72));
  remember(store, 1, s); remember(store, 1, s); assert.equal(store[1].length, 2); forget(store, s); assert.equal(store[1].length, 1);
  for (let i = 0; i < 80; i++) remember(store, 1, s); assert.equal(store[1].length, 60);
});

test('mimo se bez shody obou sítí neohlásí bez otázky', () => {
  const rad = BOARDS.soft155, e = (board, alt = []) => doubtMiss({ hit: { n: 0, m: 0 }, p: 0.97, board, alt: [{ d: { n: 0, m: 0 }, p: 0.97 }, ...alt], cands: [] }, rad);
  const a = Math.sin((-18 * Math.PI) / 180), b = Math.cos((-18 * Math.PI) / 180);
  const near = e([a * 1.03, b * 1.03]); assert.equal(label(near.hit), 'D5'); assert.equal(label(near.alt[1].d), '0'); assert.ok(near.p < 0.86);
  const far = e([a * 1.3, b * 1.3]); assert.equal(label(far.hit), '0'); assert.equal(label(far.alt[1].d), 'D5'); assert.ok(far.p < 0.86);
  const ok = { hit: { n: 5, m: 1 }, p: 0.99, board: [0, 0.8], alt: [] }; assert.equal(doubtMiss(ok, rad), ok);
});

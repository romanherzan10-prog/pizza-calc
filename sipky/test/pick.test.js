import test from 'node:test';
import assert from 'node:assert/strict';
import { addDart, editDart, newMatch, next, replay } from '../js/engine.js';
import { defaults } from '../js/games.js';

test('potvrzení nejisté šipky nechá místo zásahu, oprava ho zahodí', () => {
  const m = newMatch({ game: 'x01', o: { ...defaults('x01'), start: 301 }, players: [{ name: 'A' }, { name: 'B' }] });
  addDart(m, { n: 20, m: 1 }, { x: 0.1, y: 0.7, auto: 1, alt: ['5'] }); addDart(m, { n: 20, m: 1 }, { x: 0.1, y: 0.7, auto: 1, alt: ['5'] }); next(m);
  editDart(m, 0, { n: 20, m: 1 }); editDart(m, 1, { n: 5, m: 1 });
  assert.equal(m.log[0].x, 0.1); assert.equal(m.log[0].alt, undefined); assert.equal(m.log[1].x, undefined);
  const S = replay(m); assert.equal(S.L.p[0].left, 276); assert.equal(S.cur, 1); assert.equal(S.players[0].stat.xy.length, 1);
});

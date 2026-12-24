// Počítačový soupeř: míří tam, kam by mířil hráč, a rozptyl odpovídá jeho úrovni.
import { BOARDS, centerOf, hitAt } from './board.js';

export const LEVELS = [
  { name: 'Začátečník', mm: 58 }, { name: 'Rekreační', mm: 38 }, { name: 'Hospodský', mm: 25 }, { name: 'Ligový', mm: 18.5 }, { name: 'Pokročilý', mm: 14 }, { name: 'Expert', mm: 10.5 }, { name: 'Profík', mm: 8 },
];
export function throwAt(target, level, rnd = Math.random) {
  const rad = BOARDS.soft155, s = LEVELS[level].mm / rad.mm, [x, y] = centerOf(target, rad);
  const g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const X = x + g() * s, Y = y + g() * s;
  return { d: hitAt(X, Y, rad), x: X, y: Y };
}

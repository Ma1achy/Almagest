/**
 * Seats on a surface that zooms without end. A square of the surface's own chart holds one seat; cut in four it keeps that seat and gains three. So the seats
 * of a coarse level are among those of every finer one, and each has a birth number: the density (as a power of four) from which it is there.
 */
import { name, unit } from './chance';
export interface Seat { u: number; v: number; born: number; id: number }
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
/**
 * Walks the square (u, v) + size. `need(u, v, size)`: highest density wanted anywhere in it, as log4 of seats per unit square of the root, or below 0 for
 * nothing. Gives every seat born below what its square needs.
 */
export function seats(root: { u: number; v: number; size: number; id: number }, need: (u: number, v: number, size: number) => number, give: (s: Seat) => void, deepest = 26) {
  const first = name(root.id, 1), walk = (u: number, v: number, size: number, l: number, id: number, su: number, sv: number) => {
    if (l >= deepest || need(u, v, size) <= l) return;
    const h = size / 2, own = (su >= u + h ? 1 : 0) + (sv >= v + h ? 2 : 0), order = ORDERS[Math.floor(unit(id, 5) * 6)]!; let k = 0;
    for (let c = 0; c < 4; c++) { const cu = u + (c & 1) * h, cv = v + (c >> 1) * h, cid = name(id, c + 1, l);
      if (c === own) { walk(cu, cv, h, l + 1, cid, su, sv); continue; }
      const s = { u: cu + h * (.5 + .74 * (unit(cid, 1) - .5)), v: cv + h * (.5 + .74 * (unit(cid, 2) - .5)), born: l + Math.log(1 + order[k++]! + .999 * unit(cid, 3) + .001) / Math.log(4), id: cid };
      give(s); walk(cu, cv, h, l + 1, cid, s.u, s.v); } };
  const s = { u: root.u + root.size * (.3 + .4 * unit(first, 1)), v: root.v + root.size * (.3 + .4 * unit(first, 2)), born: 0, id: first };
  give(s); walk(root.u, root.v, root.size, 0, first, s.u, s.v);
}

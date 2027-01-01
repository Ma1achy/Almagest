import { groupsOf } from '../squares.dev.mjs';
import { GROUND, SKY, SUNLIT, THIN, THING, WATER } from './runs.dev.mjs';

// source: saved/holes.dev.mjs, black and lit by the same numbers
const BLACK = 1, LIT = 15, LIT_BESIDE = .5, AROUND_PX = 3;
// source: ESTIMATE, fewer pixels than this are the edge of a leaf or a star's gap
const LEAST_PX = 12, LAND_SHARE = .9;
const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

/** Black pieces of one kind within lit land, water or sky of that kind, also where a thing covers part of them, and sky seen through the ground. */
export function findDark({ widthPx: wide, heightPx: high, values }, told, { air = false } = {}) {
  const kinds = Uint8Array.from(told, kind => kind === SUNLIT ? GROUND : kind);
  const inner = new Uint8Array(wide * high), found = [];
  for (let y = 1; y < high - 1; y++) for (let x = 1; x < wide - 1; x++) {
    const n = y * wide + x;
    if (WAYS.every(([dx, dy]) => kinds[n + dy * wide + dx] === kinds[n])) inner[n] = 1;
  }
  // source: OURS, land and water end at the sky on a line; where they close round a piece of it, they stand open there
  for (const { x0, y0, x1, y1, all } of groupsOf(Uint8Array.from(kinds, kind => Number(kind === SKY)), wide, high)) {
    if (all.length < LEAST_PX || !x0 || !y0 || x1 === wide - 1 || y1 === high - 1) continue;
    let land = 0, other = 0;
    for (const n of all) for (const at of [n - 1, n + 1, n - wide, n + wide]) if (kinds[at] === GROUND || kinds[at] === WATER) land++; else if (kinds[at] !== SKY) other++;
    if (land > LAND_SHARE * (land + other)) found.push({ x: x0, y: y0, widthPx: x1 - x0 + 1, heightPx: y1 - y0 + 1, areaPx: all.length, of: 'sky through the ground' });
  }
  const through = found.slice();
  for (const kind of [SKY, GROUND, WATER]) {
    const is = Uint8Array.from(kinds, (k, n) => Number(k === kind && inner[n] && values[n] <= BLACK));
    for (const { x0, y0, x1, y1, all } of groupsOf(is, wide, high)) {
      if (all.length < LEAST_PX) continue;
      let same = 0, lit = 0, other = 0;
      const own = new Set(all);
      for (const n of all) for (const [dx, dy] of WAYS) {
        const x = n % wide + AROUND_PX * dx, y = (n - n % wide) / wide + AROUND_PX * dy, at = y * wide + x;
        if (x < 0 || y < 0 || x >= wide || y >= high || own.has(at)) continue;
        if (kinds[at] === kind && values[at] > BLACK) { same++; if (values[at] >= LIT) lit++; }
        else if (kinds[at] === kind) same++;
        else if (kinds[at] === THING || kinds[at] === THIN) other++;
      }
      const place = { x: x0, y: y0, widthPx: x1 - x0 + 1, heightPx: y1 - y0 + 1, areaPx: all.length };
      if (kind === SKY && through.some(hole => x0 >= hole.x && y0 >= hole.y && x1 < hole.x + hole.widthPx && y1 < hole.y + hole.heightPx)) continue;
      if (!same || lit < LIT_BESIDE * same) continue;
      // source: OURS, without air a shadow is as black as a hole; but where the ground's own law says that the sun reaches it, and no thing stands by to throw a shadow, it has no right to be black
      const sunny = kind === GROUND && !other && all.reduce((sum, n) => sum + Number(told[n] === SUNLIT), 0) > all.length / 2;
      if (kind !== SKY && !air && !sunny) continue;
      found.push({ ...place, of: sunny ? 'black ground in the sun' : ['black piece in lit sky', 'black piece of lit ground', 'black piece of lit water'][kind] });
    }
  }
  return found.sort((a, b) => b.areaPx - a.areaPx);
}

/** The share of a place where a thing stands, or the thin edge of one. */
export function shareOfThings({ x, y, widthPx, heightPx }, kinds, wide) {
  let things = 0;
  for (let v = Math.max(0, y - 1); v <= y + heightPx; v++) for (let u = Math.max(0, x - 1); u <= Math.min(wide - 1, x + widthPx); u++) { const kind = kinds[v * wide + u]; if (kind === THING || kind === THIN) things++; }
  return things / ((widthPx + 2) * (heightPx + 2));
}

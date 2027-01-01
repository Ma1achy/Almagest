import { groupsOf } from './squares.dev.mjs';

// source: OURS, a pixel without light is shown within a few levels of black; ground that is lit at all stands well above
const BLACK = 4, LIT = 20;
// source: ESTIMATE, one piece may end level by chance, and so may a few pixels of a ragged one
const LEAST_PIECES = 2, LEAST_RUN_PX = 4, LEAST_CUT_PX = 16, LEAST_DEEP_PX = 6;
// source: ESTIMATE, of the ends of black pieces near a line this many times as many lie on it as on any line beside it
const OVER_NEAR = 4, NEAR_LINES = 6;

function cutsAlong(field, flip) {
  const { widthPx, heightPx, values } = field, wide = flip ? heightPx : widthPx, high = flip ? widthPx : heightPx;
  const at = (x, y) => flip ? values[x * widthPx + y] : values[y * widthPx + x], is = new Uint8Array(wide * high);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) is[y * wide + x] = Number(at(x, y) <= BLACK);
  const piece = new Int32Array(wide * high);
  // source: OURS, the black that reaches the frame is the space about a body, or its night
  groupsOf(is, wide, high).forEach(({ x0, y0, x1, y1, all }, n) => { if (x0 > 0 && y0 > 0 && x1 < wide - 1 && y1 < high - 1) for (const k of all) piece[k] = n + 1; });
  const found = [];
  for (const [way, side] of [[1, flip ? 'to the right' : 'below'], [-1, flip ? 'to the left' : 'above']]) {
    const ends = new Int32Array(high), runs = Array.from({ length: high }, () => []);
    for (let y = 1; y < high - 1; y++) for (let x = 0, from = 0; x <= wide; x++) {
      const own = x < wide ? piece[y * wide + x] : 0, cut = own && at(x, y + way) >= LIT;
      if (cut) { ends[y]++; continue; }
      if (x - from >= LEAST_RUN_PX) runs[y].push({ from, end: x, piece: piece[y * wide + from] });
      from = x + 1;
    }
    for (let y = LEAST_DEEP_PX; y < high - LEAST_DEEP_PX; y++) {
      const deep = runs[y].filter(({ from, end }) => { const middle = (from + end) >> 1; for (let k = 1; k < LEAST_DEEP_PX; k++) if (!is[(y - way * k) * wide + middle]) return false; return true; });
      const longPx = deep.reduce((sum, { from, end }) => sum + end - from, 0), pieces = new Set(deep.map(one => one.piece)).size;
      if (pieces < LEAST_PIECES || longPx < LEAST_CUT_PX) continue;
      let near = 0;
      for (let k = Math.max(0, y - NEAR_LINES); k <= Math.min(high - 1, y + NEAR_LINES); k++) if (k !== y) near = Math.max(near, ends[k]);
      if (longPx < OVER_NEAR * near) continue;
      const line = y + Number(way > 0);
      found.push({ of: flip ? 'column' : 'row', line, side, pieces, longPx, from: deep[0].from, to: deep.at(-1).end });
    }
  }
  return found;
}

export const findCuts = field => [...cutsAlong(field, false), ...cutsAlong(field, true)].sort((a, b) => b.longPx - a.longPx);

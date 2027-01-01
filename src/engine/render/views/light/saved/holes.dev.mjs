import { groupsOf } from '../squares.dev.mjs';

// source: OURS, a pixel that nothing has lit is shown as nought, and rounding adds one at most; the night side of a ball stands above that, and its lit side well above
const BLACK = 1, LIT = 15, LEAST_PX = 80, AROUND_PX = 3;
// source: ESTIMATE, a pixel's edge stands off a straight line by up to three quarters of a pixel
const OFF_PX = .75, LEAST_SIDE_PX = 14;
// source: ESTIMATE, a piece of a two hundredth of the picture without any light, all round in lit ground, is asked about whatever its form
const LARGE_SHARE = 1 / 200;

function longestLine(at) {
  let best = 0;
  for (let from = 0; from + LEAST_SIDE_PX < at.length; from++) for (let to = from + Math.max(best, LEAST_SIDE_PX); to < at.length; to++) {
    const slope = (at[to] - at[from]) / (to - from);
    let on = true;
    for (let k = from + 1; on && k < to; k++) on = Math.abs(at[from] + slope * (k - from) - at[k]) <= OFF_PX;
    if (!on) break;
    best = to - from;
  }
  return best;
}

// source: OURS, a chord of a circle stands off it by the square of its length over eight radii, so an arc passes for straight over so many pixels; a side of a page, a facet or a strip goes on for longer
const straight = (longPx, widePx) => longPx >= Math.max(LEAST_SIDE_PX, 1.6 * Math.sqrt(8 * OFF_PX * widePx / 2));

// source: ESTIMATE, how much of what lies round a piece must be lit; where one hole is found, others beside it are asked with a lower bound, for they may lie by the night or hang together with it
const LIT_SHARE = .8, LIT_BESIDE = .5;

export function findHoles({ widthPx: wide, heightPx: high, values }) {
  const found = [], maybe = [];
  for (const { x0, y0, x1, y1, all } of groupsOf(Uint8Array.from(values, v => Number(v <= BLACK)), wide, high)) {
    if (all.length < LEAST_PX || x0 < AROUND_PX || y0 < AROUND_PX || x1 >= wide - AROUND_PX || y1 >= high - AROUND_PX) continue;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, left = new Array(h).fill(Infinity), right = new Array(h).fill(-1), top = new Array(w).fill(Infinity), bottom = new Array(w).fill(-1);
    for (const n of all) {
      const x = n % wide - x0, y = (n - n % wide) / wide - y0;
      left[y] = Math.min(left[y], x); right[y] = Math.max(right[y], x); top[x] = Math.min(top[x], y); bottom[x] = Math.max(bottom[x], y);
    }
    const sides = [left, right, top, bottom].map(longestLine).filter(longPx => straight(longPx, Math.max(w, h)));
    const large = all.length >= LARGE_SHARE * wide * high && all.length >= .2 * Math.max(w, h) ** 2;
    // source: ESTIMATE, long narrow black with two straight sides is the shadow of a ridge; a hole of two sides is a fifth as wide as long
    if (!large && (sides.length < 2 || sides.length === 2 && all.length < .2 * Math.max(w, h) ** 2)) continue;
    const around = [];
    for (let y = 0; y < h; y++) around.push(values[(y0 + y) * wide + x0 + left[y] - AROUND_PX], values[(y0 + y) * wide + x0 + right[y] + AROUND_PX]);
    for (let x = 0; x < w; x++) around.push(values[(y0 + top[x] - AROUND_PX) * wide + x0 + x], values[(y0 + bottom[x] + AROUND_PX) * wide + x0 + x]);
    const lit = around.filter(v => v >= LIT).length / around.length;
    if (lit >= LIT_BESIDE) (lit >= LIT_SHARE ? found : maybe).push({ x: x0, y: y0, widthPx: w, heightPx: h, areaPx: all.length, sides: sides.length < 2 ? 0 : sides.length });
  }
  if (found.length) found.push(...maybe);
  return found.sort((a, b) => b.areaPx - a.areaPx);
}

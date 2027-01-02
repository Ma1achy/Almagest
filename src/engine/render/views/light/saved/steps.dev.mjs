import { groupsOf } from '../squares.dev.mjs';

const WINDOW_PX = 64;
// source: Weber 1834, one level of 255 is the least step a screen shows, and a smooth slope of eight bits goes by single ones
const BAND_LEVELS = 2, FLAT_SHARE = .75, LEAST_BANDS = 3, LEAST_WIDE_PX = 4;

/** Slopes of light that go in flat bands of two levels or more. */
export function findBands({ widthPx, heightPx, values }) {
  const found = [];
  for (let y = 0; y + WINDOW_PX <= heightPx; y += WINDOW_PX) for (let x = 0; x + WINDOW_PX <= widthPx; x += WINDOW_PX) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    let flat = 0, all = 0, banded = 0;
    const steps = [];
    for (let line = 0; line < WINDOW_PX; line++) {
      let run = 1, bands = 0, way = 0, broken = false;
      for (let k = 1; k < WINDOW_PX; k++) {
        const at = (n) => values[(y + (dx ? line : n)) * widthPx + x + (dx ? n : line)], step = at(k) - at(k - 1);
        all++;
        if (step === 0) { flat++; run++; continue; }
        steps.push(Math.abs(step));
        if (run >= LEAST_WIDE_PX) bands++;
        broken ||= way * step < 0;
        way = step;
        run = 1;
      }
      if (bands >= LEAST_BANDS && !broken) banded++;
    }
    steps.sort((a, b) => a - b);
    const middle = steps[steps.length >> 1] ?? 0;
    if (flat / all < FLAT_SHARE || middle < BAND_LEVELS || steps[steps.length * .9 | 0] > 3 * middle || banded < WINDOW_PX / 2) continue;
    found.push({ x, y, widthPx: WINDOW_PX, heightPx: WINDOW_PX, levels: middle });
    break;
  }
  return found.sort((a, b) => b.levels - a.levels);
}

// source: ESTIMATE, a larger step is the edge of a thing, and a shorter line may be chance
const SEAM_LEVELS = 3, MOST_LEVELS = 40, LEAST_LONG_PX = 40, CALM = .3;
// source: OURS, a straight line in whole pixels strays from itself by the root of a twelfth, .29; half as much again for an edge that is soft
const OFF_PX = .45;

/** Straight steps of light over ground that is smooth on both sides. */
export function findSteps({ widthPx: wide, heightPx: high, values }) {
  const found = [];
  for (const [across, flip] of [[1, false], [wide, true]]) for (const sign of [1, -1]) {
    const is = new Uint8Array(wide * high);
    for (let y = 6; y < high - 6; y++) for (let x = 6; x < wide - 6; x++) {
      const n = y * wide + x, jump = sign * (values[n + across] - values[n - across]);
      if (jump < SEAM_LEVELS || jump > MOST_LEVELS) continue;
      const before = Math.max(Math.abs(values[n - 2 * across] - values[n - 5 * across]), Math.abs(values[n - 2 * across] - values[n - 3 * across]));
      const after = Math.max(Math.abs(values[n + 2 * across] - values[n + 5 * across]), Math.abs(values[n + 2 * across] - values[n + 3 * across]));
      if (Math.max(before, after) <= CALM * jump && values[n - 2 * across] > 8 && values[n + 2 * across] > 8) is[n] = 1;
    }
    for (const { x0, y0, x1, y1, all } of groupsOf(is, wide, high)) {
      const longPx = Math.max(x1 - x0, y1 - y0) + 1;
      if (longPx < LEAST_LONG_PX || all.length < longPx || (flip ? x1 - x0 < y1 - y0 : y1 - y0 < x1 - x0)) continue;
      // a sharp edge marks the pixel on either side of it, so the line goes through the middle of the marks of each row or column
      const marks = new Map();
      for (const n of all) {
        const u = flip ? n % wide : Math.floor(n / wide), t = flip ? Math.floor(n / wide) : n % wide, mark = marks.get(u) ?? [0, 0];
        marks.set(u, [mark[0] + t, mark[1] + 1]);
      }
      const line = [...marks].map(([u, [sum, count]]) => [u, sum / count]);
      let mu = 0, mt = 0;
      for (const [u, t] of line) { mu += u / line.length; mt += t / line.length; }
      let uu = 0, ut = 0;
      for (const [u, t] of line) { uu += (u - mu) ** 2; ut += (u - mu) * (t - mt); }
      const slope = ut / uu, off = Math.sqrt(line.reduce((sum, [u, t]) => sum + (t - mt - slope * (u - mu)) ** 2, 0) / line.length);
      if (off > OFF_PX) continue;
      const jumps = all.map(n => Math.abs(values[n + across] - values[n - across])).sort((a, b) => a - b);
      found.push({ x: x0, y: y0, widthPx: x1 - x0 + 1, heightPx: y1 - y0 + 1, longPx, levels: jumps[jumps.length >> 1] });
    }
  }
  return found.sort((a, b) => b.longPx * b.levels - a.longPx * a.levels);
}

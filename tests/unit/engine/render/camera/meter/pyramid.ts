import { BEYOND_TEXELS } from '../../../../../../src/engine/render/camera/graph/glare';

interface Level { w: number; h: number; v: Float64Array }

function level(w: number, h: number, f: (x: number, y: number) => number): Level {
  const v = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = f(x, y);
  return { w, h, v };
}

function tap(t: Level, tx: number, ty: number) {
  const x = Math.min(t.w - 1, Math.max(0, tx - .5)), y = Math.min(t.h - 1, Math.max(0, ty - .5));
  const a = Math.floor(x), b = Math.floor(y), c = Math.min(t.w - 1, a + 1), d = Math.min(t.h - 1, b + 1);
  const f = x - a, g = y - b, at = (i: number, j: number) => t.v[j * t.w + i]!;
  return (at(a, b) * (1 - f) + at(c, b) * f) * (1 - g) + (at(a, d) * (1 - f) + at(c, d) * f) * g;
}
const four = (t: Level, x: number, y: number, d: number) => .25 * (tap(t, x - d, y - d) + tap(t, x + d, y - d) + tap(t, x - d, y + d) + tap(t, x + d, y + d));

/** What look.wgsl spreads of the light of each pixel, as it reaches the middle of a pixel. */
export function spreadOf(width: number, height: number, weights: readonly number[], light: (x: number, y: number) => number) {
  const k = [.125, .375, .375, .125], n = weights.length, size = (i: number) => [width, height].map(s => Math.ceil(s / 2 ** (i + 1)) + 2 * BEYOND_TEXELS) as [number, number];
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height ? light(x, y) : 0;
  const down = [level(...size(0), (x, y) => { let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += k[i]! * k[j]! * inside(2 * (x - BEYOND_TEXELS) + i - 1, 2 * (y - BEYOND_TEXELS) + j - 1); return s; })];
  for (let i = 1; i < n; i++) { const s = down[i - 1]!; down.push(level(...size(i), (x, y) => four(s, 2 * (x + .5) - BEYOND_TEXELS, 2 * (y + .5) - BEYOND_TEXELS, .75))); }
  let sum: Level = { ...down[n - 1]!, v: down[n - 1]!.v.map(v => v * weights[n - 1]!) };
  for (let i = n - 2; i >= 0; i--) { const here = down[i]!, above = sum; sum = level(here.w, here.h, (x, y) => four(above, .5 * (x + .5 + BEYOND_TEXELS), .5 * (y + .5 + BEYOND_TEXELS), .5) + weights[i]! * here.v[y * here.w + x]!); }
  return (x: number, y: number) => tap(sum, .5 * (x + .5) + BEYOND_TEXELS, .5 * (y + .5) + BEYOND_TEXELS);
}

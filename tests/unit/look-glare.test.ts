/** The glare of a look round a sun far over white: the pyramid of look.wgsl done over in numbers. */
import { expect, it } from 'vitest';
import { LOOKS, contrastLevels, lookLevels, lookWeights } from '../../src/engine/camera/graph/looks';

interface Level { w: number; h: number; v: Float64Array }
const level = (w: number, h: number, f: (x: number, y: number) => number): Level => { const v = new Float64Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = f(x, y); return { w, h, v }; };
/** One bilinear tap at shares of the picture. */
const tap = (t: Level, u: number, v: number) => { const x = Math.min(t.w - 1, Math.max(0, u * t.w - .5)), y = Math.min(t.h - 1, Math.max(0, v * t.h - .5)), a = Math.floor(x), b = Math.floor(y), c = Math.min(t.w - 1, a + 1), d = Math.min(t.h - 1, b + 1), f = x - a, g = y - b, at = (i: number, j: number) => t.v[j * t.w + i]!; return (at(a, b) * (1 - f) + at(c, b) * f) * (1 - g) + (at(a, d) * (1 - f) + at(c, d) * f) * g; };
/** Glare of a sun of `radius` dots at (cx, cy), 60,000 times white. `old`: as it was, with one tap and two levels fewer. */
function glare(cx: number, cy: number, radius: number, old = false, W = 1512, H = 945) {
  const look = LOOKS.signature, n = old ? contrastLevels(H) : lookLevels(H), all = lookWeights(look, H).map(x => x[0]).slice(0, n), whole = all.reduce((a, b) => a + b, 0), weights = all.map(x => x / whole), k = [.125, .375, .375, .125], sun = (x: number, y: number) => (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius ? 1 : 0, w2 = Math.ceil(W / 2), h2 = Math.ceil(H / 2), down: Level[] = [];
  down.push(level(w2, h2, (x, y) => { if (Math.abs(2 * x - cx) > radius + 4 || Math.abs(2 * y - cy) > radius + 4) return 0; let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += k[i]! * k[j]! * sun(2 * x + i - 1, 2 * y + j - 1); return s; }));
  for (let i = 1; i < n; i++) { const s = down[i - 1]!, w = Math.max(1, w2 >> i), h = Math.max(1, h2 >> i), dx = .75 / s.w, dy = .75 / s.h; down.push(level(w, h, (x, y) => { const u = (x + .5) / w, v = (y + .5) / h; return .25 * (tap(s, u - dx, v - dy) + tap(s, u + dx, v + dy) + tap(s, u + dx, v - dy) + tap(s, u - dx, v + dy)); })); }
  const wide = (t: Level, u: number, v: number) => old ? tap(t, u, v) : .25 * (tap(t, u - .5 / t.w, v - .5 / t.h) + tap(t, u + .5 / t.w, v - .5 / t.h) + tap(t, u - .5 / t.w, v + .5 / t.h) + tap(t, u + .5 / t.w, v + .5 / t.h));
  let sum: Level | null = null;
  for (let i = n - 2; i >= 0; i--) { const here = down[i]!, before: Level = sum ?? { ...down[n - 1]!, v: down[n - 1]!.v.map(v => v * weights[n - 1]!) }; sum = level(here.w, here.h, (x, y) => wide(before, (x + .5) / here.w, (y + .5) / here.h) + weights[i]! * here.v[y * here.w + x]!); }
  return (x: number, y: number) => 6e4 * look.glare * tap(sum!, (x + .5) / W, (y + .5) / H);
}
/** How far from the middle the glare is over `light`, in sixteen directions. */
const reaches = (at: ReturnType<typeof glare>, light: number, cx: number, cy: number) => Array.from({ length: 16 }, (_, k) => { const a = k * Math.PI / 8; let r = 0; while (r < 460 && at(cx + r * Math.cos(a), cy + r * Math.sin(a)) > light) r++; return r; });
const PLACES = [[784, 531], [756, 472], [700, 480]] as const;
it('is round about a sun far over white, wherever it stands', () => {
  for (const [cx, cy] of PLACES) for (const light of [1, .1]) { const r = reaches(glare(cx, cy, 3), light, cx, cy); expect(Math.max(...r) / Math.min(...r), `${cx} ${light}`).toBeLessThan(1.25); }
  const was = PLACES.map(([cx, cy]) => { const r = reaches(glare(cx, cy, 3, true), .1, cx, cy); return Math.max(...r) / Math.min(...r); }); expect(Math.max(...was)).toBeGreaterThan(1.3);
});
it('fades out slowly and has no edge', () => {
  const [cx, cy] = PLACES[0], mean = (r: number[]) => r.reduce((a, b) => a + b, 0) / r.length, ratio = (old: boolean) => { const g = glare(cx, cy, 3, old); return mean(reaches(g, .03, cx, cy)) / mean(reaches(g, .1, cx, cy)); };
  expect(ratio(true)).toBeLessThan(1.2); expect(ratio(false)).toBeGreaterThan(1.4);
});
it('keeps all of the light', () => { for (const h of [300, 945, 1890]) expect(lookWeights(LOOKS.signature, h).reduce((s, x) => s + x[0], 0)).toBeCloseTo(1, 10); });

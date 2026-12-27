/** The glare of a look round a sun far over white: the pyramid of look.wgsl done over in numbers. */
import { expect, it } from 'vitest';
import { LOOKS, contrastLevels, lookLevels, lookWeights } from '../../../../../src/engine/camera/graph/looks';

import { blur, scatter, tap } from './pyramid';
/** Glare of a sun of `radius` dots at (cx, cy), 60,000 times white. `old`: as it was, with one tap and two levels fewer. */
function glare(cx: number, cy: number, radius: number, old = false, W = 1512, H = 945) {
  const look = LOOKS.signature, n = old ? contrastLevels(H) : lookLevels(H), all = lookWeights(look, H).map(x => x[0]).slice(0, n), whole = all.reduce((a, b) => a + b, 0), weights = all.map(x => x / whole), k = [.125, .375, .375, .125], sun = (x: number, y: number) => (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius ? 1 : 0, w2 = Math.ceil(W / 2), h2 = Math.ceil(H / 2);
  const down = blur(w2, h2, n, (x, y) => { if (Math.abs(2 * x - cx) > radius + 4 || Math.abs(2 * y - cy) > radius + 4) return 0; let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += k[i]! * k[j]! * sun(2 * x + i - 1, 2 * y + j - 1); return s; });
  const sum = scatter(down, weights, old);
  return (x: number, y: number) => 6e4 * look.glare * tap(sum, (x + .5) / W, (y + .5) / H);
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

import { expect, it } from 'vitest';
import { glareLevels, SCATTERED, scatteredPerSr } from '../../../../../../src/engine/render/camera/graph/glare';
import { lookLevels } from '../../../../../../src/engine/render/camera/graph/looks';
import { spreadOf } from './pyramid';

const glare = (cx: number, cy: number, radius: number, width = 1512, height = 945) => spreadOf(width, height, glareLevels(height, lookLevels(height)).map(w => w * SCATTERED), (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius ? 1 : 0);
type Glare = ReturnType<typeof glare>;
const reaches = (at: Glare, least: number, cx: number, cy: number) => Array.from({ length: 16 }, (_, k) => { const a = k * Math.PI / 8; let r = 0; while (r < 460 && at(cx + r * Math.cos(a), cy + r * Math.sin(a)) > least) r += .25; return r; });
const LIGHT = 6e4;

it.each([[784, 531], [756, 472], [700, 480]])('is round about a sun far over white, which stands at %i %i', (cx, cy) => {
  const at = glare(cx, cy, 3);
  for (const light of [1, .1]) { const r = reaches(at, light / LIGHT, cx, cy); expect(Math.max(...r) / Math.min(...r), `${light}`).toBeLessThan(1.25); }
});
it('fades out slowly and has no edge', () => {
  const at = glare(784, 531, 3), mean = (light: number) => reaches(at, light / LIGHT, 784, 531).reduce((a, b) => a + b, 0);
  expect(mean(.03) / mean(.1)).toBeGreaterThan(1.4);
});
// source: of these places one stands beside the edge, where the light that goes over it may neither come back nor pile up
it.each([[300, .52, .56], [300, .34, .73], [300, .02, .03], [945, .52, .56], [945, .34, .73]])('falls off about a point as the glass of a lens scatters, in a picture %i pixels high, from %f %f', (height, across, down) => {
  const width = Math.round(1.6 * height), cx = Math.round(across * width), cy = Math.round(down * height), at = glare(cx, cy, .5, width, height), pixelRad = 55 * Math.PI / 180 / height;
  for (const r of [3, 6, 12, 24, 48, 96, 192, 384]) {
    const ring = Array.from({ length: 64 }, (_, k) => [Math.round(cx + r * Math.cos(k * Math.PI / 32)), Math.round(cy + r * Math.sin(k * Math.PI / 32))] as const).filter(([x, y]) => x >= 0 && y >= 0 && x < width && y < height);
    if (ring.length < 8) continue;
    const share = ring.reduce((sum, [x, y]) => sum + at(x, y) / (scatteredPerSr(Math.hypot(x - cx, y - cy) * pixelRad) * pixelRad ** 2), 0) / ring.length;
    expect(Math.abs(share - 1), `${r} px ${share}`).toBeLessThan(.3);
  }
});
it('gives the levels all that a lens scatters, which is some two parts in a hundred, at any height', () => {
  // source: the sum over all ways of scatteredPerSr, in even steps of the root of the angle
  let sum = 0;
  for (let i = 0; i < 1e5; i++) { const a = (i + .5) / 1e5, off = a ** 4 * Math.PI / 2; sum += scatteredPerSr(off) * 2 * Math.PI * off * 4 * a ** 3 * Math.PI / 2 / 1e5; }
  expect(sum / SCATTERED).toBeCloseTo(1, 4);
  expect(SCATTERED).toBeGreaterThan(.01);
  expect(SCATTERED).toBeLessThan(.03);
  for (const height of [300, 945, 1890]) expect(glareLevels(height, lookLevels(height)).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
});

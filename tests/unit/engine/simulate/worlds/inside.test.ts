import { expect, it } from 'vitest';
import { childOf } from '../../../../../src/core/random/chain';
import { FIRST, insideOf } from '../../../../../src/makers/land/planet-sites/land/inside';
import { BOTTOM_M, TOP_M, sheet, world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';

const worlds = Array.from({ length: 400 }, (_, i) => insideOf(childOf(7, 'world', i), 3.71)), land = { seed: 4, gravity: 3.71, oldestGyr: 3.85 };
// source: first dry world before per-world volcanoes, 24 face and 6 close heights to the centimetre
const KEPT = [
  1267.75,
  2373.58,
  -3925.51,
  -3963.35,
  1566.67,
  6075.08,
  3862.34,
  1343.51,
  1709.11,
  1068.25,
  868,
  -4042.11,
  2731.07,
  1907.99,
  3002.92,
  -3754.41,
  -4050.52,
  -2976.59,
  -3999.18,
  -3734.36,
  1582.17,
  3043.52,
  1856.03,
  1785.92,
  3236.73,
  3311.15,
  3317.21,
  3281.97,
  3315.98,
  3269.79
];
it('the first dry world has its heights to the centimetre', () => {
  const w = world(land, 3.39e6),
    a: number[] = [];
  expect(w.inside).toBe(FIRST);
  for (let f = 0; f < 6; f++) { const h = sheet(w, f, 0, 0, 0, 65, 65).h; for (let k = 300; k < h.length; k += 1000) a.push(h[k]!); }
  const h = sheet(w, 3, 9, 9000, 12000, 33, 33).h;
  for (let k = 50; k < h.length; k += 200) a.push(h[k]!);
  expect(a).toHaveLength(KEPT.length); a.forEach((x, i) => { expect(Math.abs(x - KEPT[i]!), String(i)).toBeLessThan(0.011); });
});
it('every dry world has its volcanoes and its rift at places of its own', () => {
  const first = worlds.map(w => w.swells[0]?.at).filter(x => !!x), mean = [0, 1, 2].map(c => first.reduce((a, v) => a + v![c]!, 0) / first.length);
  expect(Math.hypot(...mean)).toBeLessThan(0.15);
  expect(new Set(worlds.map(w => w.shields.length)).size).toBeGreaterThan(5);
  const torn = worlds.filter(w => w.rift).length;
  expect(torn).toBeGreaterThan(120);
  expect(torn).toBeLessThan(320);
  for (const w of worlds) if (w.rift) {
    const { pole, from, ahead } = w.rift, dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    expect(Math.abs(dot(pole, from))).toBeLessThan(1e-9);
    expect(Math.abs(dot(ahead, from))).toBeLessThan(1e-9);
  }
});
it('small worlds have none, heavy ones low mountains, and all stay in the shell that a ray searches', () => {
  expect(Array.from({ length: 50 }, (_, i) => insideOf(childOf(8, 'world', i), 1.5).shields.length).every(n => n === 0)).toBe(true);
  expect(Math.max(...Array.from({ length: 100 }, (_, i) => Math.max(0, ...insideOf(childOf(8, 'world', i), 9.8).shields.map(v => v.height))))).toBeLessThan(6000);
  for (let i = 0; i < 12; i++) {
    const w = world({ ...land, seed: 100 + i, inside: childOf(7, 'world', i) }, 3.39e6);
    for (let f = 0; f < 6; f++) for (const h of sheet(w, f, 1, 0, 0, 129, 129).h) { expect(h).toBeLessThan(TOP_M); expect(h).toBeGreaterThan(BOTTOM_M); }
  }
}, 120000);

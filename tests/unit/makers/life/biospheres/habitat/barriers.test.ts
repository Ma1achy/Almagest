import { expect, it } from 'vitest';
import { buildBarrierGraph } from '../../../../../../src/makers/life/biospheres/habitat/barriers';
import { noise } from '../../../../../../src/makers/land/terrain/noise';

const RADIUS_M = 6.371e6, LANDS_KM = 1e-6;

// source: a way from one land to another over a third one is a way, so the sea between two is never more than the sea on both sides of any third
it.each([[1, 300], [2, 0], [3, 900]])('finds no sea wider than the way over a third land, seed %i', (seed, seaM) => {
  const graph = buildBarrierGraph(d => 2600 * (noise(d[0] * 1.7, d[1] * 1.7, d[2] * 1.7, seed) + 0.5 * noise(d[0] * 5, d[1] * 5, d[2] * 5, seed + 9)) - seaM, RADIUS_M);
  const lands = graph.landRegions, sea = (a: number, b: number) => a === b ? 0 : graph.barrierBetween(a, b).seaKm;
  let longer = 0, apart = 0;
  for (const { id: a } of lands) for (const { id: b } of lands) {
    if (sea(a, b) > 0) apart++;
    expect(sea(a, b)).toBe(sea(b, a));
    for (const { id: c } of lands) if (sea(a, b) > sea(a, c) + sea(c, b) + LANDS_KM) longer++;
  }
  expect(apart).toBeGreaterThan(20);
  expect(longer).toBe(0);
});

import { expect, it } from 'vitest';
import { allot, allowedPx, Costs, NEAR_M, NEAR_PX, SOFT_PX } from '../../../../../../src/engine/render/things/room/allot';

// source: a small plant and a wood as steps.json and sprays.json tell them, in metres of error and in triangles
const PLANT_M = [0.08, 0.055, 0.03, 0.012, 0.006, 0.002], PLANT_TRIANGLES = [16, 24, 64, 192, 512, 2000], TREE_M = [0.6, 0.3, 0.1, 0.03], TREE_TRIANGLES = [600, 2400, 9600, 40000], FOCAL_PX = 752;
const pxOf = (errorsM: readonly number[], distM: number) => errorsM.map(m => m * FOCAL_PX / distM);

it('leaves nothing within ten metres coarser than it may be there, whatever stands far off, while the near ones fit', () => {
  for (const woods of [0, 200, 20_000]) {
    const costs = new Costs(1), near = Array.from({ length: 24 }, (_, i) => ['near ' + i, 1.5 + (NEAR_M - 1.5) * i / 23] as const);
    costs.add('wood', woods, pxOf(TREE_M, 60), 120, level => TREE_TRIANGLES[level]!);
    for (const [key, distM] of near) { costs.serve(key, distM, pxOf(PLANT_M, distM)); costs.add(key, 40, pxOf(PLANT_M, distM), 0.5 * FOCAL_PX / distM, level => PLANT_TRIANGLES[level]!); }
    const most = 6_200_000 + 600 * woods, { steps, triangles } = allot(costs, most, new Map());
    expect(triangles).toBeLessThanOrEqual(most);
    for (const [key, distM] of near) { const allowed = allowedPx(steps.get(key)!, 1), px = pxOf(PLANT_M, distM).find(at => at <= allowed) ?? 0; expect(px, `${key} at ${distM.toFixed(1)} m beside ${woods} trees`).toBeLessThanOrEqual(NEAR_PX * 1.001); }
  }
});

it('never leaves a plant to its single flat leaves because others took the room', () => {
  for (const most of [2e7, 1e6, 4e4]) {
    const costs = new Costs(1), plants = Array.from({ length: 40 }, (_, i) => ['plant ' + i, 11 + i] as const);
    costs.add('rocks', 5000, [60, 20, 5, 1], 80, level => [12, 200, 2000, 9000][level]!);
    for (const [key, distM] of plants) { costs.soften(key); costs.add(key, 12, pxOf(TREE_M, distM), 4000 / distM, level => TREE_TRIANGLES[level]!); }
    const { steps, triangles } = allot(costs, most, new Map()), allowed = plants.map(([key]) => allowedPx(steps.get(key)!, 1));
    expect(triangles, `of ${most}`).toBeLessThanOrEqual(Math.max(most, 40 * 12 * TREE_TRIANGLES[0]! + 5000 * 12));
    if (most === 2e7) expect(Math.max(...allowed)).toBeLessThanOrEqual(SOFT_PX);
  }
});

it('holds what is shown against a gain of one step', () => {
  const costs = new Costs(1); costs.add('plant', 1, pxOf(PLANT_M, 12), 100, level => PLANT_TRIANGLES[level]!);
  const best = allot(costs, 1e6, new Map()).steps.get('plant')!;
  expect(allot(costs, 1e6, new Map([['plant', best + 1]])).steps.get('plant')).toBe(best + 1);
  expect(allot(costs, 1e6, new Map([['plant', best + 6]])).steps.get('plant')).toBe(best);
});

it('serves the nearest first and as far as the room goes when not even the near ones fit', () => {
  const costs = new Costs(1);
  for (const [key, distM] of [['far', 9], ['feet', 2]] as const) { costs.serve(key, distM, pxOf(PLANT_M, distM)); costs.add(key, 1000, pxOf(PLANT_M, distM), 100, level => PLANT_TRIANGLES[level]!); }
  const { steps } = allot(costs, 2_100_000, new Map());
  expect(allowedPx(steps.get('feet')!, 1)).toBeLessThan(allowedPx(steps.get('far')!, 1));
});

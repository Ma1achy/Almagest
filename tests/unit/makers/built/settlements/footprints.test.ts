import { inside } from '../../../../../src/makers/built/towns/settlements/land/geo';
import { pointInPolygon } from '../../../../../src/makers/built/settlements/town/geometry';
import * as study from '../../../../../src/makers/built/towns/settlements/plan';
import { expect, it } from 'vitest';
import { buildingFootprintsForLot, type LotPlanForm } from '../../../../../src/makers/built/settlements/town/footprints';

function plan(planForm: LotPlanForm, widthM: number, depthM: number) {
  return buildingFootprintsForLot({
    ring: [[0, 0], [widthM, 0], [widthM, depthM], [0, depthM]],
    planForm, frontEdgeIndex: 0, plotSeed: 7, closed: true, use: 'home',
  });
}

// source: cloud/settlements d2f53bc62 plan.ts block and towns.ts ERAS
it('keeps the setback, rear outshot and garden depths of the measured lots', () => {
  const [front, rear] = plan('terrace', 5.2, 21);
  expect(front).toEqual([[0, 1.2], [5.2, 1.2], [5.2, 8.5], [0, 8.5]]);
  expect(rear).toEqual([[0, 8.5], [2.6, 8.5], [2.6, 13], [0, 13]]);
  expect(plan('villa', 16, 42)[0]!.map(p => p[1])).toEqual([9, 9, 21, 21]);
  expect(plan('semi', 12, 32)[0]![0]).toEqual([2.4, 6.5]);
  expect(plan('slab', 40, 50)[0]![0]).toEqual([2.4, 18]);
});

it('leaves the back of a court open and gives a tower its podium', () => {
  const court = plan('court', 46, 44);
  expect(court).toHaveLength(3);
  expect(court[1]![2]).toEqual([12.5, 41]);
  expect(court[2]![0]).toEqual([33.5, 13]);
  expect(plan('court', 24, 44)).toHaveLength(1);
  const tower = plan('tower', 48, 44);
  expect(tower).toHaveLength(2);
  expect(tower[0]![2]).toEqual([46, 42]);
  expect(tower[1]![0]![0]).toBeGreaterThan(2);
});

it('reserves a barn behind farmhouses with land and a tower beside the nave', () => {
  const lot = {
    ring: [[0, 0], [22, 0], [22, 42], [0, 42]], planForm: 'row',
    frontEdgeIndex: 0, plotSeed: 23, closed: false, use: 'home',
  } as const;
  expect(buildingFootprintsForLot(lot)).toHaveLength(1);
  const [house, barn] = buildingFootprintsForLot({ ...lot, farm: true });
  expect(barn![0]![1]).toBeGreaterThan(house![2]![1]);
  const [nave, tower] = buildingFootprintsForLot({ ...lot, use: 'sacred' });
  expect(tower![1]![0]).toBeCloseTo(nave![0]![0]);
  expect(tower![0]![0]).toBeGreaterThanOrEqual(0);
});

it('uses the same seeded setbacks for the study and the live survey', () => {
  // source: cloud/settlements d2f53bc62 plan.ts block at seed 7, metres from the street corner.
  expect(plan('shed', 60, 70)[0]![2]![1]).toBeCloseTo(53.89688635276615, 9);
  expect(plan('tower', 48, 44)[1]![0]![0]).toBeCloseTo(10.786779266212834, 9);
});

it('leaves the study the shared lot footprint without a second map renderer', () => {
  expect(typeof study.block).toBe('function');
  for (const drawing of ['draw', 'lots', 'sheet', 'INK']) expect(study).not.toHaveProperty(drawing);
});

it('checks field and garden boundaries with the same polygon test', () => {
  expect(inside).toBe(pointInPolygon);
  const ring = [[0, 0], [8, 0], [8, 8], [4, 4], [0, 8]] as const;
  expect(inside(ring, 4, 5)).toBe(false);
  expect(inside(ring, 4, 3)).toBe(true);
});

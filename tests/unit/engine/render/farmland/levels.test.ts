import { expect, it } from 'vitest';
import { childFrame, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { parsecM } from '../../../../../src/core/physics/constants';
import { failed, succeeded } from '../../../../../src/core/result';
import { farmLevels, type FarmPicture } from '../../../../../src/engine/render/farmland/levels';
import { farmSurveys } from '../../../../../src/engine/render/farmland/survey';
import type { FarmRegion } from '../../../../../src/makers/built/farmland/gives';
import { parcelsIn } from '../../../../../src/makers/built/farmland/parcels';
import { polygonAreaM2, polygonCentroid } from '../../../../../src/makers/built/settlements/units';
import { makeTestEye, sampleLevels } from '../level/sample';

const radiusM = 6_371_000;
const frame = childFrame(universeFrame(), { id: 'world', kind: 'body', unitPc: 1 / parsecM });
const roots = ['farmland/region'];
const rings = parcelsIn({ centreM: [0, 0], sideM: 80, grade: [0, 0], pattern: 'open strips', holdings: 2 });
const region: FarmRegion = { address: 'region', centre: [0, 0, 1], spanM: 80, cellM: 80, cells: [{
  address: 'cell', centreM: [0, 0], fields: rings.map((ringM, i) => ({
    address: 'field-' + i, settlement: 'town', settlementCentreM: [0, 0], ringM, centreM: polygonCentroid(ringM), planAreaM2: polygonAreaM2(ringM),
    pattern: i === 0 ? 'open strips' : 'pasture', use: i === 0 ? 'grain' : 'pasture', soilFertility: 0.8, grade: 0, distanceToFreshWaterM: 500,
  })),
}] };

it('uses the existing frame budget for field outlines and keeps the area mark when the budget is full', () => {
  const groundSizesM: number[] = [];
  const picture: FarmPicture = { frame, abandoned: false, surveys: farmSurveys([region]), ground: { radiusM,
    at: spot => { groundSizesM.push(spot.cellM); return succeeded({ reliefM: 42, figureRiseM: 0 }); },
  } };
  const levels = farmLevels(() => [picture], (_address, fault) => { throw new Error(fault.kind); });
  const far = makeTestEye(frame, [0, 0, radiusM * 2], 0n);
  const close = makeTestEye(frame, [0, 0, radiusM + 240], 0n);
  const coarse = sampleLevels({ roots, levels }, far, 50);
  expect(coarse.reading.chosen['farmland/region']).toBe(1);
  expect(coarse.scene.marks.count).toBe(1);
  expect(groundSizesM).toEqual([region.spanM]);

  const limited = sampleLevels({ roots, levels }, close, 1);
  expect(limited.reading.chosen['farmland/patch']).toBe(1);
  expect(limited.scene.marks.count).toBe(1);

  const fine = sampleLevels({ roots, levels }, close, 50);
  expect(fine.reading.chosen['farmland/field']).toBe(2);
  expect(fine.scene.lines.count).toBe(16);
  const xyz = Array.from(fine.scene.lines.floats.slice(0, 3));
  expect(Math.hypot(...xyz)).toBeCloseTo(radiusM + 42, 0);
});

it('reports unavailable ground for a survey and leaves nothing painted over it', () => {
  const fault = { kind: 'part-not-in-yet', what: 'ground at field corners' } as const;
  const picture: FarmPicture = { frame, abandoned: false, surveys: farmSurveys([region]), ground: { radiusM, at: () => failed(fault) } };
  const missing: string[] = [];
  const levels = farmLevels(() => [picture], (address, why) => missing.push(`${address} ${why.kind}`));
  const close = makeTestEye(frame, [0, 0, radiusM + 240], 0n);
  const view = sampleLevels({ roots, levels }, close, 50);
  expect(view.scene.lines.count).toBe(0);
  expect(view.scene.marks.count).toBe(0);
  expect(missing).toEqual(['region part-not-in-yet']);
});

it('keeps the patch mark when a fine field in the patch is still waiting for ground', () => {
  const fault = { kind: 'part-not-in-yet', what: 'fine ground' } as const;
  const picture: FarmPicture = { frame, abandoned: false, surveys: farmSurveys([region]), ground: { radiusM,
    at: spot => spot.cellM < region.cellM && spot.direction[1] < 0 ? failed(fault) : succeeded({ reliefM: 42, figureRiseM: 0 }),
  } };
  const missing: string[] = [];
  const levels = farmLevels(() => [picture], (address, why) => missing.push(`${address} ${why.kind}`));
  const close = makeTestEye(frame, [0, 0, radiusM + 240], 0n);
  const view = sampleLevels({ roots, levels }, close, 50);
  expect(view.reading.chosen['farmland/patch']).toBe(1);
  expect(view.scene.marks.count).toBe(1);
  expect(view.scene.lines.count).toBe(0);
  expect(missing).toEqual(['field-1 part-not-in-yet']);
});

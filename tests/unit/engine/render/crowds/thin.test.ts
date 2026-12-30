import { expect, it } from 'vitest';
import { runGpuCrowd } from './wgsl-run';
import { evaluateReferenceCrowd } from '../../../../../src/engine/render/crowds/reference';
import { thinned } from '../../../../../src/engine/render/crowds/thin.twin';
import { ALL_CROWD_SWITCHES, NO_PARENT_CELL, type CrowdSceneInput } from '../../../../../src/engine/render/crowds/types';

const LOTS = 100_000;
it.each([0.05, 0.3, 0.75, 1.2, 1.49, 1.5, 4])('keeps the cover of things %f pixels wide within one part in a thousand', widthPx => {
  let cover = 0, most = 0;
  for (let i = 0; i < LOTS; i++) {
    const swell = thinned(widthPx, 1.5, (i + 0.5) / LOTS);
    cover += swell * swell / LOTS;
    most = Math.max(most, swell * widthPx);
  }
  expect(cover).toBeCloseTo(1, 3);
  if (widthPx < 1.5) expect(most).toBeCloseTo(1.5 / Math.sqrt(0.75), 2);
});

function herd(count: number, distanceM: number): CrowdSceneInput {
  return {
    width: 320, height: 200, nearM: 0.1, targetErrorPx: 1, minSizePx: 1.5, logDepthSpan: 24, switches: { ...ALL_CROWD_SWITCHES, occlusionCull: false },
    archetypes: [{ key: 'one', emittedWm2Sr: [0, 0, 0], transmission: 0, pointRadiusM: 0, lods: [{ key: 'one/0', indexCount: 36, firstIndex: 0, baseVertex: 0, resident: true, errorM: 0, lowerM: 0 }] }],
    cells: [{ key: 'cell', owner: 'test', frameIndex: 0, center: [0, 0, distanceM], radiusM: 40, parentIndex: NO_PARENT_CELL, ready: true, replaced: false, keepPoint: true, bornS: 0, growS: 0, coarseLowerM: 0, minPixelSize: 0 }],
    instances: Array.from({ length: count }, (_, i) => ({ cellIndex: 0, archetypeIndex: 0, position: [i * 0.618034 % 1 * 20 - 10, 0, distanceM] as [number, number, number], radiusM: 0.5, scaleM: 1, rotation: [0, 0, 0, 1] as [number, number, number, number],
      reflectance: [0.5, 0.5, 0.5] as const, thin: true, lot: (i + 0.5) / count })),
  };
}
it('drops the same far things on the chip as in the slow reference, by the share of their area', () => {
  const near = herd(400, 40), far = herd(400, 400), focalPx = 300;
  expect(evaluateReferenceCrowd(near, undefined, focalPx).counts.drawnInstances).toBe(400);
  const shown = evaluateReferenceCrowd(far, undefined, focalPx), chip = runGpuCrowd(far, undefined, focalPx);
  const share = (1 / 399.5 * focalPx / 1.5) ** 2;
  expect(shown.counts.drawnInstances / 400).toBeCloseTo(share, 2);
  expect(chip.counts.drawnInstances).toBe(shown.counts.drawnInstances);
  expect(chip.counts.culledSmall).toBe(shown.counts.culledSmall);
});

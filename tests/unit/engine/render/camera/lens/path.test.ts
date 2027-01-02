import { expect, it } from 'vitest';
import { prepareRayTraceContext, traceOpticalPath } from '../../../../../../src/engine/render/camera/lens/raytrace';
import type { LensSurface } from '../../../../../../src/engine/render/camera/lens/prescription';

it('counts glass twice more on a ghost path and cuts both paths at the same edge', () => {
  const front: LensSurface = {
    radiusMm: Infinity, semiDiameterMm: 1, thicknessMm: 2, glassIndex: 1.5, abbeNumber: 0, coating: 'uncoated',
  };
  const ctx = prepareRayTraceContext([front, { ...front, glassIndex: 1 }], 550);
  for (const ghost of [undefined, { bounceA: 1, bounceB: 0 }]) {
    const ray = (x: number) => traceOpticalPath(ctx, x, 0, -1, 0, 0, 1, Infinity, ghost);
    expect(ray(0).oplMm).toBe(ghost ? 12 : 6);
    expect(ray(1.0001).survived).toBe(false);
  }
});

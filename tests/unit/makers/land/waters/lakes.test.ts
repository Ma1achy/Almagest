import { expect, it } from 'vitest';
import { len, scale, sub, unit } from '../../../../../src/core/math/vec';
import { eastNorthAt } from '../../../../../src/makers/land/waters/compass';
import { bentPlaceM, inlandWaterAt } from '../../../../../src/makers/land/waters/rivers/inland';

it('samples a lake at the same bent coordinates used to carve its ground page', () => {
  const radiusM = 6_371_000, seed = 17, cellM = 2;
  const direction = unit([0.4, 0.7, 0.6]);
  const placeM = scale(direction, radiusM);
  const bentM = bentPlaceM(placeM, cellM, radiusM, seed);
  const lakeRadiusM = len(sub(placeM, bentM)) / 4;
  expect(lakeRadiusM).toBeGreaterThan(20);
  const lakeDirection = unit(bentM);
  const world = { seed, radiusM, lakes: Float32Array.of(...lakeDirection, lakeRadiusM, 1000, 25) };
  const [east, north] = eastNorthAt(direction);
  const read = inlandWaterAt(world, direction, east, north, () => 1020, cellM);
  expect(read.hit).toMatchObject({ kind: 'lake', baseLevelM: 1000, baseDepthM: expect.closeTo(25, 3) });
});

import { expect, it } from 'vitest';
import { groundSky } from '../../../../../../src/kinds/land/planet/land/page/sky';
import { SIDE } from '../../../../../../src/kinds/land/planet/land/ground/under';
import type { GroundSamples } from '../../../../../../src/engine/render/matter/gives';
import type { Vec3 } from '../../../../../../src/core/physics/frames/coordinates';
import { unit } from '../../../../../../src/core/math/vec';

function ground(ridgeM: number) {
  const pointsM: Vec3[] = [];
  for (let y = 0; y <= SIDE; y++) for (let x = 0; x <= SIDE; x++)
    pointsM.push([x - 2, y - 2, 100 + (x === 3 ? ridgeM : 0)]);
  const page: GroundSamples = { pointsM, radiusM: 100, names: ['basalt'], shares: new Float32Array(pointsM.length).fill(1),
    tile: { face: 4, i: 0, j: 0, level: 0 } };
  return groundSky(page, [0,0,100], [0,0,1]);
}

it('closes the projected sky only where the drawn ridge stands and identifies the faces that return light', () => {
  const plain = ground(0), ridge = ground(1);
  const sun = unit([1,0,.1]);
  expect(plain.horizonSine(sun)).toBe(0);
  expect(plain.returns).toEqual([]);
  expect(ridge.horizonSine(sun)).toBeCloseTo(Math.SQRT1_2);
  expect(ridge.horizonSine(unit([-1,0,.1]))).toBe(0);
  const share = ridge.returns.reduce((total, r) => total + r.share, 0);
  expect(share).toBeGreaterThan(0);
  expect(share).toBeLessThan(.5);
  for (const { triangle } of ridge.returns) expect(triangle).toBeLessThan(2 * SIDE * SIDE);
});

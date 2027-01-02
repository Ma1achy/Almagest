import { expect, it } from 'vitest';
import { cloudComponents, localClouds, localParents } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/local-ism';
import { columnTargets, inverseWeight } from '../../../../../../../src/makers/cosmos/galaxy/physics/dust/field';
import { rotate, type Vector3 } from '../../../../../../../src/core/math/vec';

it('preserves each Planck integral through the Edenhofer fit in both density representations', () => {
  const k = 2.6 / .55;
  const packets = localClouds(k, 1);
  let i = 0;
  for (const parent of localParents(k)) {
    const parts = cloudComponents(parent);
    expect([2, 4]).toContain(parts.length);
    expect(parts.reduce((sum, p) => sum + p.mass, 0)).toBeCloseTo(parent.mass, 12);
    for (const p of parts) {
      const q = packets[i++]!;
      expect(q.pos).toEqual(p.centre);
      expect(Math.min(...p.sigma)).toBeGreaterThan(0);
      expect(p.sigma[0]).toBe(Math.max(...p.sigma));
      expect(2 * Math.PI * q.tauV0 * q.scale[0] * q.scale[1] * q.scale[2] / Math.min(...q.scale))
        .toBeCloseTo(p.mass, 12);
      expect(Math.hypot(...q.quat)).toBeCloseTo(1, 10);
      const basis: Vector3[] = [[1, 0, 0], [0, 1, 0], [0, 0, -1]];
      for (const [j, axis] of basis.entries()) {
        rotate(q.quat, axis).forEach((value, k) => expect(value).toBeCloseTo(p.axes[j]![k]!, 10));
      }
    }
  }
  expect(i).toBe(packets.length);
  expect(i + 64).toBeLessThanOrEqual(128);
  expect(localClouds(k, 0)).toEqual([]);
});

it('evaluates the measured column relations only inside the fitted range', () => {
  expect(columnTargets(.25)).toBeUndefined();
  expect(columnTargets(.9)).toBeUndefined();
  expect(inverseWeight(1e6, 10)).toBeUndefined();
  const solar = columnTargets(8.2 / 12.5)!;
  expect(solar.sigmaLn).toBeCloseTo(1.098, 3);
  expect(solar.alpha).toBeCloseTo(2.692, 3);
  expect(inverseWeight(6.08e10, 12.5)).toBeCloseTo(.06476, 5);
});

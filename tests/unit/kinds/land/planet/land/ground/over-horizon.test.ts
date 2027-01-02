import { expect, it } from 'vitest';
import { overHorizon } from '../../../../../../../src/kinds/land/planet/land/ground/ask';
import type { Vector3 } from '../../../../../../../src/core/math/vec';

const RADIUS = 6371, seen = (heightKm: number, awayKm: number, high = 0) => {
  const angle = awayKm / RADIUS, mid: Vector3 = [Math.sin(angle), 0, Math.cos(angle)];
  return !overHorizon({ eye: [0, 0, RADIUS + heightKm] }, RADIUS, 0, { mid, reach: 0, high });
};
it('hides what lies past the horizon of the eye, and not what stands up over it', () => {
  // source: acos(R / (R + h)) R, 112.9 km for an eye 1 km up
  expect(seen(1, 112)).toBe(true);
  expect(seen(1, 114)).toBe(false);
  expect(seen(1, 114, .05)).toBe(true);
  expect(seen(12_000, 7_500)).toBe(true);
  expect(seen(12_000, 7_900)).toBe(false);
});

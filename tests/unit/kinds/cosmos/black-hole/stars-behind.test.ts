import { expect, it } from 'vitest';
import { catchAngle, skyBend, sweep } from '../../../../../src/core/physics/light/lens/sweep';
import type { Vector3 } from '../../../../../src/core/math/vec';
import type { Sight } from '../../../../../src/engine/render/picture/projection';
import { starsBehind } from '../../../../../src/kinds/cosmos/black-hole/picture/stars-behind';

it('bends as the weak field does far from the hole, and sends light on straight when nothing is near', () => {
  const r = 1e6, ring = Math.sqrt(4 / r), { images } = skyBend(r);
  for (const source of [.5 * ring, ring, 3 * ring]) {
    const root = Math.sqrt(source ** 2 + 4 * ring ** 2), x = source / ring, plus = .5 + (x * x + 2) / (2 * x * Math.sqrt(x * x + 4)), [first, second] = images(source);
    expect(first!.turn / ((source + root) / 2)).toBeCloseTo(1, 1);
    expect(second!.turn / ((root - source) / 2)).toBeCloseTo(1, 1);
    expect(first!.gain / plus).toBeCloseTo(1, 0);
  }
  expect(images(1)[0]!.turn).toBeCloseTo(1, 4);
  expect(sweep(r, 1)).toBeCloseTo(Math.PI - 1, 4);
});

it('moves the stars behind a hole out of its shadow, both images of each, and leaves those before it', () => {
  const r = 60, sight = { eye: [0, 0, 0], camera: (v: Vector3): Vector3 => v } as unknown as Sight;
  const star = (x: number, z: number) => { const row = new Float32Array(12); row.set([x, 0, z, 0, 1, 1, 1, 0, 1]); return [...row]; };
  const data = Float32Array.from([...star(.02, 10), ...star(.02, .5), ...star(3, 10)]);
  const { count, data: out } = starsBehind({ count: 3, data, hasOpaque: false, generalCandidates: 0 }, { wayInCamera: [0, 0, 1], distanceM: 1, distanceRg: r }, () => sight);
  expect(count).toBe(5);
  const turn = (i: number) => Math.atan2(out[12 * i]!, out[12 * i + 2]!);
  expect(turn(0)).toBeGreaterThan(catchAngle(r));
  expect(turn(1)).toBeLessThan(-catchAngle(r));
  expect([...out.subarray(24, 36)]).toEqual([...data.subarray(12, 24)]);
  expect(turn(3)).toBeGreaterThan(Math.atan2(3, 10));
  expect(Math.hypot(out[0]!, out[1]!, out[2]!)).toBeCloseTo(10, 3);
});

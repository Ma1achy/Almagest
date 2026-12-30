import { expect, it } from 'vitest';
import { eyeOf, windowOf } from '../../../../../src/kinds/cosmos/black-hole/picture/eye';
import { thinDisc } from '../../../../../src/kinds/cosmos/black-hole';
import { parsecM } from '../../../../../src/core/physics/constants';
import type { Sight } from '../../../../../src/engine/render/picture/projection';

const view = { width: 100, height: 60, focalPx: 80 };
const sight: Sight = { eye: [0, 0, 100 / parsecM], camera: ([x, y, z]) => [x, -y, -z], ray: () => [0, 0, 1] };
const hole = { address: 'h', atM: [0, 0, 0] as [number, number, number], gravityRadiusM: 2, axis: [0, 0, 1] as [number, number, number], disc: thinDisc(10, .1, 20, 1), moment: 0n };

it('stands the eye in the disc frame, in units of GM/c^2, looking at the hole', () => {
  const from = eyeOf(hole, sight, { unitPc: 1 });
  expect(Math.hypot(...from.eye)).toBeCloseTo(50, 6);
  expect(from.eye[2]).toBeCloseTo(50, 6);
  expect(from.fwd.reduce((a, x, i) => a - x * from.eye[i]! / 50, 0)).toBeCloseTo(1, 6);
  expect(from.centreM[2]).toBeCloseTo(100, 6);
});

it('cuts the picture to where the gas can be', () => {
  expect(windowOf([0, 0, 100], 5, view)).toEqual({ x: 45, y: 25, w: 10, h: 10 });
  expect(windowOf([0, 0, -100], 5, view)).toBeNull();
  expect(windowOf([0, 0, 1], 5, view)).toEqual({ x: 0, y: 0, w: 100, h: 60 });
});

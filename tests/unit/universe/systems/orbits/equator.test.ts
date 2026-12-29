import { expect, it } from 'vitest';
import { cross, dot, len, sub } from '../../../../../src/core/math/vec';
import { applyEdits } from '../../../../../src/universe/systems/edit';
import { pairSystem } from '../../../../../src/universe/systems/stars/feeding/record';
import { equator, places } from '../../../../../src/universe/systems/orbits/orbit';
import { bodyOf } from '../../../../../src/universe/systems/record';

it.each([
  { inc: 0, node: 0, peri: 0 },
  { inc: .2, node: .5, peri: .7 },
])('keeps a circular moon orbit around a planet tipped by a quarter turn (%j)', angles => {
  const seed = pairSystem({ seed: 1, mass: 1, age: 5, metals: 0, compact: 'dwarf-nova' });
  const added = applyEdits(seed, { '+A#1': 'planet', '+A#1-#1': 'moon' }).system;
  const distanceM = 400_000_000;
  const { system, unplaced } = applyEdits(added, {
    'A#1.orbit.inc': angles.inc, 'A#1.orbit.node': angles.node, 'A#1.orbit.peri': angles.peri,
    'A#1.tilt': Math.PI / 2, 'A#1.lean': 0, 'A#1-#1.orbit.a': distanceM,
  });
  expect(unplaced).toEqual([]);
  const [x, y, pole] = equator(system, bodyOf(system, 'A#1')!);
  const positions = places(system, 0n);
  const separation = sub(positions.get('A#1-#1')!, positions.get('A#1')!);
  expect(len(separation) / distanceM).toBeCloseTo(1, 11);
  expect(len(x)).toBeCloseTo(1, 12);
  expect(len(y)).toBeCloseTo(1, 12);
  expect(dot(cross(x, y), pole)).toBeCloseTo(1, 12);
});

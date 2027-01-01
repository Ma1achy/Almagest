import { expect, it } from 'vitest';
import { add, cross, dot, len, unit, type Vector3 } from '../../../../src/core/math/vec';
import * as solid from '../../../../src/engine/simulate/solid/geometry/vec';
import * as terrain from '../../../../src/makers/land/terrain/noise';
import * as surface from '../../../../src/makers/land/surfaces/core';
import * as motion from '../../../../src/makers/shared/motion/det';
import * as climate from '../../../../src/universe/systems/air/climate/math';
import * as flight from '../../../../src/ui/flight/travel';

it('uses one vector algebra with the direction policy of each caller', () => {
  const zero: Vector3 = [0, 0, 0];
  for (const kit of [solid, terrain, surface, flight]) {
    expect(kit.cross).toBe(cross);
    expect(kit.dot).toBe(dot);
    expect(kit.add).toBe(add);
    expect(kit.unit(zero)).toEqual(kit === solid ? [0, 0, 1] : zero);
    expect(kit.unit([3e200, 4e200, 0])[0]).toBeCloseTo(.6, 15);
  }
  expect(len([3, 4, 0])).toBe(5);
  expect(motion.vUnit(zero)).toEqual([1, 0, 0]);
  expect(motion.vUnit([0, 1e-13, 0], [0, 0, 1])).toEqual([0, 0, 1]);
  expect(climate.unit3(zero)).toEqual(unit(zero));
  expect(climate.unit3([1e-21, 0, 0])[0]).toBeCloseTo(.1, 15);
});

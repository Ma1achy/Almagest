import { expect, it } from 'vitest';
import { GroundTold } from '../../../../../../src/engine/render/volume/scene/bodies';
import { ARRIVES_S, Passing } from '../../../../../../src/engine/run/level/passing';
import type { Vec3 } from '../../../../../../src/core/physics/frames/coordinates';

// source: seed 1 star 11/0/0/0/39, what its dry world A2 sends back by the mean of its kind and by its own ground
const KIND: Vec3 = [.061, .06, .053], OWN: Vec3 = [.118, .106, .068];
const look = (sent: Vec3, surfaceM: number) => ({ watts: sent, reflected: sent, alone: sent, surfaceM });

it('lets a ball pass to the look of its own ground in steps too small to be seen as a jump', () => {
  const told = new GroundTold(), passing = new Passing(), seen: number[] = [];
  for (let frame = 0; frame < 90; frame++) {
    passing.frame(frame / 60);
    const weighed = frame >= 30, shown = told.seen('A2', weighed ? look(OWN, -66) : look(KIND, 0), weighed, passing);
    if (shown.surfaceM) expect((shown.watts[0] - KIND[0]) / (OWN[0] - KIND[0])).toBeCloseTo(shown.surfaceM / -66, 9);
    seen.push(shown.watts[0]);
  }
  const steps = seen.slice(1).map((x, i) => Math.abs(x / seen[i]! - 1));
  expect(Math.max(...steps)).toBeLessThan(.05);
  expect(seen[30 + Math.ceil(60 * ARRIVES_S) + 1]).toBe(OWN[0]);
  expect(passing.untilS).toBeGreaterThan(.5);
  expect(passing.untilS).toBeLessThanOrEqual(31 / 60 + ARRIVES_S);
});

it('shows a ball whose ground was weighed before it was seen by that ground at once', () => {
  expect(new GroundTold().seen('A2', look(OWN, -66), true, new Passing(3)).watts).toEqual(OWN);
});

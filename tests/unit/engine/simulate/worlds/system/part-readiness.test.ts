import { expect, it } from 'vitest';
import { placed, systemFrame } from '../../../../../../src/session/star-systems/scene';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../../../../src/universe/systems/make';

it('names even a thin ring in a placed scene and drops it at zero depth', () => {
  const system = makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 });
  const b = system.bodies.find(b => b.ring)!;
  const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]);
  const show = (depth: number) => {
    b.ring = { ...b.ring!, depth };
    return placed(system, frame, 0n, null, 32).spheres.find(s => s.id === b.id)!.ring;
  };
  expect(show(1e-7)?.depth).toBe(1e-7);
  expect(show(0)).toBeUndefined();
});

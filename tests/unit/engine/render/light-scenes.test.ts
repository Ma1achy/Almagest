import { expect, it } from 'vitest';
import { systemOfFrame } from '../../../../src/engine/run/worlds/records';
import { lightScenes } from './light-scenes';

it('places every requested view and forms each distinct system once', () => {
  const star = { seed: 1, age: 4.57, mass: 1, metals: 0, compact: 'sun' } as const;
  const scenes = lightScenes([
    { system: { ...star, at: [1, 0, 0] } },
    { system: { ...star, at: [2, 0, 0] } },
    { system: { ...star, seed: 2, at: [3, 0, 0] } },
  ], []);
  expect(scenes.map(scene => scene.frame.offset)).toEqual([[1, 0, 0], [2, 0, 0], [3, 0, 0]]);
  expect(systemOfFrame(scenes[1]!.frame)).toBe(systemOfFrame(scenes[0]!.frame));
  expect(systemOfFrame(scenes[2]!.frame)).not.toBe(systemOfFrame(scenes[0]!.frame));
  expect(scenes[1]!.spheres).toEqual(scenes[0]!.spheres);
});

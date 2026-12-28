import { expect, it } from 'vitest';
import { ask, choose, make } from '../../../../../src/engine/render/level/choice';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { emptyReading, makeTestEye } from './sample';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import type { World } from '../../../../../src/engine/render/level/world';

it.each([false, true])('keeps the parent when a child repeats it, using slots %s', slots => {
  const parent = { address: 'home', ...slots && { slot: 1 } };
  const world: World = { roots: ['missing', 'land'], levels: {
    land: {
      here: () => [{ address: 'invalid' }, parent],
      size: cell => ({ distanceM: 1, radiusM: 1, errorM: cell === parent ? 2 : -1 }),
      children: () => ['land'], flat: () => {},
    },
  } };
  const reading = emptyReading({ ...makeTestEye(universeFrame(), [0, 0, 0], 0n), focalPx: 1 });
  const roots = ask(world, reading, parent, world.roots);
  const chosen = choose(world, reading, roots, { budget: 2, errorPx: 1 });
  make(world, reading, chosen, new FlatScene());
  expect(reading.choices.map(c => c.address)).toEqual(['home']);
  expect(reading.faults).toContain('missing home — Register this level');
  expect(reading.faults).toContain('land invalid — Supply non-negative distances in metres');
  expect(reading.faults).toContain('land home — A child returned to its parent');
});

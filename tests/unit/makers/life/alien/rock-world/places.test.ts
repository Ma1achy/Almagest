import { expect, it } from 'vitest';
import { ROCK_PLACES } from '../../../../../../src/makers/life/alien/rock-world/index';
import old from './places.reference.json';

it('has all nine', () => {
  expect(ROCK_PLACES).toHaveLength(9);
  expect(Object.keys(old).sort()).toEqual([...ROCK_PLACES].sort());
  const files = Object.keys(import.meta.glob('./parts/scenes/*.test.ts')).map(path => path.slice('./parts/scenes/'.length, -'.test.ts'.length));
  expect(files.sort()).toEqual([...ROCK_PLACES].sort());
});

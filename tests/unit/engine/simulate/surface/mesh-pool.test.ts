import { expect, it } from 'vitest';
import { atlasDirection, atlasPlan } from '../../../../../src/engine/render/matter/surface/impostor';

it('fits whole directional sets in the layer and byte budgets and unfolds both poles', () => {
  const bytes = 9 * 64 ** 2 * 17;
  expect(atlasPlan(64, 3, 2 * bytes - 1, 128).slots).toBe(1);
  expect(atlasPlan(64, 3, 10 * bytes, 17).slots).toBe(1);
  expect(atlasDirection(4, 3)[2]).toBe(1);
  expect(atlasDirection(0, 3)[2]).toBe(-1);
  expect(() => atlasDirection(9, 3)).toThrow('grid');
  expect(() => atlasPlan(64, 1, bytes, 10)).toThrow('samples');
});

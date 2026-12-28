import { expect, it, vi } from 'vitest';
import { gamerSum } from '../../../../../../../src/makers/cosmos/galaxy/physics/dust/gamer';

const loadField = vi.hoisted(() => vi.fn());
vi.mock('../../../../../../../src/makers/cosmos/galaxy/physics/dust/field', async original => {
  loadField();
  return original();
});

it('loads the GAMER sampler without loading the field that uses it', () => {
  expect(gamerSum).toBeTypeOf('function');
  expect(loadField, 'Get the shear and dust frame directly from frame.ts').not.toHaveBeenCalled();
});

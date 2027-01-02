import { expect, it } from 'vitest';
import { footprint } from '../../../../../../../src/makers/cosmos/galaxy/physics/gas/footprint';
import { USUAL_SPIRAL_RECORD } from '../../../../../../../src/makers/cosmos/galaxy/laws/records';

it('includes the thin disc in a halo-sized cell, preserving its volume and centre', () => {
  const { shape } = USUAL_SPIRAL_RECORD;
  const parts = [...footprint(shape, [32, 32, 32], 64, false)];
  expect(parts.reduce((sum, part) => sum + part.share, 0)).toBe(1);
  expect(parts.some(part => part.pointKpc[2] <= shape.discHeightKpc)).toBe(true);
  for (const i of [0, 1, 2]) expect(parts.reduce((sum, part) => sum + part.share * part.pointKpc[i]!, 0)).toBeCloseTo(32);
});

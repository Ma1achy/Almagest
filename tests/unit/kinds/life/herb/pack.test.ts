import { expect, it } from 'vitest';
import { PACKS, heldStrokes } from '../../../../../src/kinds/life/herb/pack';
import { workerFaults } from '../../../../../src/core/workers/spawn';

it('finds the strokes of every pack in its file, whatever else has been loaded', () => {
  for (const ids of PACKS.values()) heldStrokes(ids[0]!);
  expect(workerFaults).toEqual([]);
});

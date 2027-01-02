import { expect, it } from 'vitest';
import { LEDGER_BYTES, ledger } from '../../../../../src/core/memory/ledger';
import { partsOf } from '../../../../../src/engine/simulate/life/tree/parts';

it('keeps the fallen logs of a wood within the bytes of its thread, however many lie there', () => {
  for (let id = 0; id < 80_000; id++) partsOf({ species: 'oak', stand: 0, g: 10, log: { r: .2, L: 6, ground: [0, .1, .1, 0], id } });
  const held = ledger.byOwner();
  expect(held['forms of trees']).toBeGreaterThan(1e6);
  expect(ledger.bytes).toBeLessThanOrEqual(LEDGER_BYTES);
});

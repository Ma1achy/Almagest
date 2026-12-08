/** `lensAuto` (ADR 0114): cluster member halos at galaxy strength. */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { lensHalos } from '../../src/sim/lens';

const members = (lensAuto: number, seed: number) => {
  const P = presetParams('Lens: galaxy cluster', seed, { lensAuto });
  return lensHalos(P)
    .filter((h) => h.member)
    .map((h) => h.b / P.lensR);
};

describe('lensAuto', () => {
  it('leaves v21 member strengths (0.07–0.24 of θE) at 0', () => {
    for (let s = 1; s <= 10; s++)
      for (const b of members(0, s)) expect(b).toBeGreaterThanOrEqual(0.07 - 1e-9);
  });
  it('holds every member to 0.02–0.07 of θE', () => {
    let n = 0;
    for (let s = 1; s <= 10; s++)
      for (const b of members(1, s)) {
        n++;
        expect(b).toBeGreaterThanOrEqual(0.02 - 1e-9);
        expect(b).toBeLessThanOrEqual(0.07 + 1e-9);
      }
    expect(n).toBeGreaterThan(40);
  });
});

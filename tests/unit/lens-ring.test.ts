/** The page's ring radius (`lensRingOverrides`, ADR 0120). */
import { describe, expect, it } from 'vitest';
import { RING_PER_RE, lensRingOverrides } from '../../src/core/lens-ring';
import { PRESETS } from '../../src/core/presets';

describe('lensRingOverrides', () => {
  it('sets the ring to 1.7 of the lensing galaxy radius on the galaxy lenses', () => {
    for (const name of ['Lens: Einstein ring', 'Lens: a quad', 'Lens: Einstein cross (quasar)']) {
      const re = PRESETS[name]?.re ?? 0;
      expect(lensRingOverrides(name).lensR).toBeCloseTo(RING_PER_RE * re, 1);
    }
  });
  it('leaves the cluster and the other presets alone', () => {
    expect(lensRingOverrides('Lens: galaxy cluster')).toEqual({});
    expect(lensRingOverrides('Barred spiral')).toEqual({});
    expect(lensRingOverrides('Layered: lensed merger')).toEqual({});
  });
  it('makes every ring smaller than v21 drew it', () => {
    for (const name of Object.keys(PRESETS)) {
      const o = lensRingOverrides(name).lensR;
      if (o !== undefined) expect(o).toBeLessThan(PRESETS[name]?.lensR ?? 0);
    }
  });
});

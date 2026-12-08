/** The page's ring radius (`lensRingOverrides`, ADR 0120, 0126). */
import { describe, expect, it } from 'vitest';
import { RING_PER_RE, lensRingOverrides } from '../../src/core/lens-ring';
import { PRESETS } from '../../src/core/presets';

describe('lensRingOverrides', () => {
  it('sets the ring to RING_PER_RE of the lensing galaxy radius on the galaxy lenses', () => {
    for (const name of ['Lens: Einstein ring', 'Lens: a quad', 'Lens: Einstein cross (quasar)']) {
      const re = PRESETS[name]?.re ?? 0;
      expect(lensRingOverrides(name).lensR).toBeCloseTo(RING_PER_RE * re, 1);
    }
  });
  it('thins the host so the ring is not swallowed by its glare, never adding stars', () => {
    for (const name of ['Lens: Einstein ring', 'Lens: a quad']) {
      const o = lensRingOverrides(name).stars ?? 0;
      expect(o).toBeGreaterThan(0);
      expect(o).toBeLessThanOrEqual(PRESETS[name]?.stars ?? 9500);
    }
  });
  it('draws the host small enough that the ring lies clear of it (ADR 0128)', () => {
    for (const name of ['Lens: Einstein ring', 'Lens: a quad']) {
      const o = lensRingOverrides(name);
      expect(o.re ?? 99).toBeLessThan(o.lensR ?? 0);
      expect(o.re ?? 99).toBeLessThan(PRESETS[name]?.re ?? 0);
      expect(o.lensSize ?? 99).toBeLessThanOrEqual(PRESETS[name]?.lensSize ?? 0);
      expect(o.lensStars ?? 99999).toBeLessThanOrEqual(PRESETS[name]?.lensStars ?? 0);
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

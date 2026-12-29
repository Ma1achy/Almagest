/** The page's ring radius (`lensRingOverrides`, ADR 0120, 0126). */
import { describe, expect, it } from 'vitest';
import { QUAD_SRC_SIZE, RING_R_PAGE, lensRingOverrides } from '../../src/core/lens-ring';
import { PRESETS } from '../../src/core/presets';

describe('lensRingOverrides', () => {
  it('sets the ring to RING_R_PAGE on the galaxy lenses, so the images stand apart (ADR 0128 (amended))', () => {
    for (const name of ['Lens: Einstein ring', 'Lens: a quad', 'Lens: Einstein cross (quasar)']) {
      expect(lensRingOverrides(name).lensR).toBe(RING_R_PAGE);
    }
    // 84 px per unit on an 800 px plate: the images lie 0.1–0.17 of the plate from the centre
    expect((RING_R_PAGE * 84) / 800).toBeGreaterThan(0.1);
    expect((RING_R_PAGE * 84) / 800).toBeLessThan(0.17);
  });
  it('draws the quad from a small source near the centre, so its four images are separate', () => {
    const o = lensRingOverrides('Lens: a quad');
    expect(o.lensSize).toBe(QUAD_SRC_SIZE);
    expect(o.lensSrc ?? 1).toBeLessThanOrEqual(0.05);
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

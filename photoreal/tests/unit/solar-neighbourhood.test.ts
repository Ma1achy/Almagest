import { describe, expect, it } from 'vitest';
import {
  CATALOGUE_V, ageForColour, catalogueStars, meanExtinctionV, ownedByCatalogue,
} from '../../src/photometric/scene/solar-neighbourhood';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../src/photometric/milky-way';

const kpc = MILKY_WAY_KPC_PER_UNIT;
const apparent = (s: { x: number; y: number; z: number; lum1e6LsunR: number }) => {
  const d = Math.hypot(s.x - SUN_POSITION[0], s.y - SUN_POSITION[1], s.z - SUN_POSITION[2]) * kpc;
  return 4.65 - 2.5 * Math.log10(s.lum1e6LsunR * 1e6) + 5 * Math.log10(d * 100) +
    meanExtinctionV(d, (s.z - SUN_POSITION[2]) * kpc / d);
};

describe('solar-neighbourhood catalogue', () => {
  const stars = catalogueStars(kpc);
  it('holds the naked-eye sky', () => {
    expect(stars.length).toBeGreaterThan(8000);
    // Sirius, V = -1.46, at 2.6 pc; r is about 0.1 mag fainter for an A1 star.
    const sirius = stars.reduce((a, b) => apparent(b) < apparent(a) ? b : a);
    expect(apparent(sirius)).toBeGreaterThan(-1.8);
    expect(apparent(sirius)).toBeLessThan(-1.0);
    expect(Math.hypot(sirius.x - SUN_POSITION[0], sirius.y - SUN_POSITION[1], sirius.z - SUN_POSITION[2]) * kpc)
      .toBeCloseTo(.0026, 3);
  });
  it('owns every catalogue star and nothing the Sun sees fainter', () => {
    // The rule is in r and the selection in V: allow V - r for the reddest stars.
    let owned = 0;
    for (const s of stars) {
      expect(apparent(s)).toBeLessThan(CATALOGUE_V + .5);
      owned += +ownedByCatalogue(s.x, s.y, s.z, s.lum1e6LsunR, kpc);
    }
    expect(owned / stars.length).toBeGreaterThan(.85);
    // A solar-type star at 100 pc (V ~ 9.8) stays procedural; an A0 V star there is owned.
    const at = [SUN_POSITION[0] + .1 / kpc, SUN_POSITION[1], SUN_POSITION[2]] as const;
    expect(ownedByCatalogue(...at, 1e-6, kpc)).toBe(false);
    expect(ownedByCatalogue(...at, 50e-6, kpc)).toBe(true);
  });
  it('extinction grows with distance and saturates off the plane', () => {
    expect(meanExtinctionV(0, 0)).toBe(0);
    expect(meanExtinctionV(1, 0)).toBeCloseTo(1, 1);
    expect(meanExtinctionV(2, 1)).toBeLessThan(.11);
    expect(meanExtinctionV(2, .1)).toBeGreaterThan(meanExtinctionV(1, .1));
  });
  it('maps colour to a monotonic population age', () => {
    let last = 0;
    for (let gr = -.6; gr <= 1; gr += .05) {
      const age = ageForColour(gr);
      expect(age).toBeGreaterThanOrEqual(last);
      last = age;
    }
  });
});

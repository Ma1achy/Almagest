import { expect, it } from 'vitest';
import { stellarMasses } from '../../../../../../../src/makers/cosmos/galaxy/physics/stars/masses';
import { MIN_STAR_MASS_SUNS } from '../../../../../../../src/universe/ages/stellar-track';
import { heaviestLivingMsun } from '../../../../../../../src/makers/cosmos/galaxy/laws/structure/structures';

it('redistributes both excess and missing mass within the limits at birth and death', () => {
  const stars = [{ massSun: .08, ageGyr: 1 }, { massSun: .95, ageGyr: 10 }, { massSun: .5, ageGyr: .01 }];
  for (const total of [.25, 4]) {
    const masses = stellarMasses(stars, total);
    expect(masses.reduce((a, b) => a + b)).toBeCloseTo(total, 14);
    for (const [i, mass] of masses.entries()) {
      expect(mass).toBeGreaterThanOrEqual(MIN_STAR_MASS_SUNS);
      expect(mass).toBeLessThanOrEqual(heaviestLivingMsun(stars[i]!.ageGyr));
    }
  }
});

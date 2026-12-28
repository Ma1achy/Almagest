import { describe, expect, it } from 'vitest';
import { compileBandLut } from '../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { galaxyRedshifts, observationAt } from '../../../../../../src/makers/cosmos/galaxy/spectrum/photometry';
import { LUT_FLUX } from '../../../../../../src/makers/cosmos/galaxy/spectrum/band-table';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';

describe('each galaxy is seen through the picture\'s bands at its own redshift', () => {
  it('leaves a galaxy at the scene\'s redshift alone, and dims the rest by (1 + z)^-3', () => {
    const obs = { ...makeDefaultObs(), redshiftZ: .1, distanceMpc: 400 };
    expect(observationAt(obs, .1)).toBe(obs);
    expect(galaxyRedshifts({}, obs)).toEqual([.1]);
    expect(galaxyRedshifts({ placements: [{ centre: [0, 0, 0], angleDeg: 0, scale: 1 }, { centre: [1, 0, 0], angleDeg: 0, scale: 1, redshiftZ: .5 }] }, obs)).toEqual([.1, .5]);
    const flux = (o: typeof obs) => compileBandLut(o).lut[LUT_FLUX]!;
    expect(flux(observationAt(obs, .5)) / flux(obs)).toBeCloseTo((1.1 / 1.5) ** 3, 5);
  });
});

import { describe, expect, it } from 'vitest';
import sed from '../../../../../src/generated/default_sed_v2.json';
import { BAND_LUT_HEADER_VEC4S as H, BAND_LUT_N_AGE as A } from '../../../../../src/makers/galaxy/spectrum/band-table';
import { compileBandLut, observationAt } from '../../../../../src/makers/galaxy/spectrum/spectra';
import { bandGrainOptics } from '../../../../../src/makers/galaxy/physics/dust/grain';
import { makeDefaultObs } from '../../../../../src/session/defaults';

const um = sed.scrubber.wavelength_um;
/** Starlight in a band of a population of 10^logAge yr and solar metallicity, without the distance and (1 + z) factor. */
const star = (band: string, z: number, logAge: number) => {
  const obs = { ...makeDefaultObs(), presentMode: 2, surveyPreset: 'custom_bands', bandIds: [band, band, band], distanceMpc: 1, redshiftZ: z } as ReturnType<typeof makeDefaultObs>;
  const lut = compileBandLut(obs).lut, a = sed.grids.log10_age_yr.reduce((b, x, i, t) => Math.abs(x - logAge) < Math.abs(t[b]! - logAge) ? i : b, 0);
  return lut[4 * (H + 3 * A + a)]! / (1 + z);
};

describe('bands of a galaxy at any redshift', () => {
  it('agrees with FSPS\'s own integrals at their redshifts', () => {
    const worst: Record<string, number> = {};
    for (const [id, b] of Object.entries(sed.bands)) {
      if (id === 'wise.w3') continue;   // baked for the other kind of detector
      const units = star('sdss.r', 0, 7) / sed.bands['sdss.r'].star_cont_by_z[0]![3]![sed.grids.log10_age_yr.findIndex((x) => x > 6.95)]!;
      sed.grids.redshift_z.forEach((z, i) => {
        if (b.effective_wavelength_um * .8 / (1 + z) < .1) return;
        const own = b.star_cont_by_z[i]![3]![sed.grids.log10_age_yr.findIndex((x) => x > 6.95)]!;
        worst[id] = Math.max(worst[id] ?? 0, Math.abs(star(id, z, 7) / own / units - 1));
      });
    }
    console.log('rest-frame shift against FSPS, 10 Myr:', Object.entries(worst).map(([k, v]) => `${k} ${(100 * v).toFixed(1)}%`).join(' '));
    expect(Object.values(worst).sort((x, y) => x - y)[Math.floor(Object.values(worst).length / 2)]!).toBeLessThan(.01);
    expect(Math.max(...Object.values(worst))).toBeLessThan(.06);
  });

  it('goes on past z = 4 without a step or a stop', () => {
    for (const id of ['jwst.nircam.f200w', 'jwst.miri.f770w']) for (let z = 3.5; z < 12.5; z += .05)
      expect(Math.abs(Math.log(star(id, z + .05, 7) / star(id, z, 7))), `${id} ${z}`).toBeLessThan(.12);
    // F200W at z = 12 sees 1,540 A, at z = 4 sees 4,000 A.
    const uv = um.findIndex((x) => x > 2 / 13), a = sed.grids.log10_age_yr.findIndex((x) => x > 6.95);
    const spec = sed.scrubber.star_cont[3]![a]!, blue = um.findIndex((x) => x > .4);
    expect(star('jwst.nircam.f200w', 12, 7) / star('jwst.nircam.f200w', 4, 7) / (spec[uv]! / spec[blue]!)).toBeCloseTo(1, 0);
  });

  it('drops out where the band lies below the Lyman limit', () => {
    expect(star('sdss.g', 5.6, 7)).toBe(0);
    expect(star('jwst.nircam.f115w', 14, 7)).toBe(0);
    expect(star('jwst.nircam.f200w', 12, 7)).toBeGreaterThan(0);
    for (const z of [0, 4, 8, 12, 15]) { const o = bandGrainOptics('jwst.nircam.f200w', z)!; expect(o.k).toBeGreaterThan(0); expect(o.k).toBeLessThan(6); }
  });

  it('makes finite tables for a galaxy at z = 12 in a nearby scene', () => {
    const o = observationAt({ ...makeDefaultObs(), distanceMpc: 100, redshiftZ: .023 }, 12);
    expect(compileBandLut(o).lut.every(Number.isFinite)).toBe(true);
  });
});

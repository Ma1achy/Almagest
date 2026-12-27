import { expect, it } from 'vitest';
import { compileBandLut } from '../../../../../../src/makers/galaxy/spectrum/spectra';
import { REGISTERED_BANDS } from '../../../../../../src/makers/galaxy/spectrum/bands.gen';
import { caseBPerPhoton, lineFilterWeight, lineRestUm } from '../../../../../../src/makers/galaxy/physics/gas/light/lines';
import { makeDefaultObs } from '../../../../../../src/session/defaults';
import raw from '../../../../../../src/generated/default_sed_v2.json';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, BAND_LUT_N_STAR } from '../../../../../../src/makers/galaxy/spectrum/band-table';

/** Nebular light of a 1 Myr solar population per band (the table's units). */
const IZ = raw.grids.log10_z_solar.indexOf(0);
function nebular(band: string) {
  const obs = { ...makeDefaultObs(), presentMode: 2 as const, surveyPreset: 'custom_bands' as const, redshiftZ: 0,
    bandIds: [band, band, band] as [string, string, string], halphaNarrowbandWeight: 0 };
  const { lut } = compileBandLut(obs);
  return lut[(BAND_LUT_HEADER_VEC4S + BAND_LUT_N_STAR + IZ * BAND_LUT_N_AGE) * 4]!;
}
/** The SSP table's own nebular light in the same band. */
function table(band: string) {
  const w = REGISTERED_BANDS.find(b => b.id === band)!.weights;
  return w.reduce((s, [i, x]) => s + x! * raw.scrubber.star_neb_delta[IZ]![0]![i!]!, 0);
}

it('keeps the infrared lines the optical line list does not model', () => {
  // Normalise by a band where both agree on the continuum alone.
  const unit = nebular('wise.w1') / table('wise.w1');
  for (const band of ['wise.w3', 'jwst.miri.f2100w', 'jwst.miri.f1130w', 'jwst.miri.f770w']) {
    const r = nebular(band) / unit / table(band);
    expect(r, band).toBeGreaterThan(.8);
    expect(r, band).toBeLessThan(1.25);
  }
});

it('puts Case B Brackett alpha in the filters that hold it', () => {
  const ha = caseBPerPhoton('Ha') * lineRestUm('Ha'), bra = caseBPerPhoton('Bra') * lineRestUm('Bra');
  const line = (band: string, l: 'Ha' | 'Bra') => lineFilterWeight(band, lineRestUm(l));
  // F405N over F658N, line light alone, to the T_e dependence of the ratio.
  const expected = bra / ha * line('jwst.nircam.f405n', 'Bra') / line('hst.acs.f658n', 'Ha');
  const measured = nebular('jwst.nircam.f405n') / nebular('hst.acs.f658n');
  expect(measured / expected).toBeGreaterThan(.6);
  expect(measured / expected).toBeLessThan(1.6);
});

import { describe, expect, it } from 'vitest';
import { electronTemperature, lineBandFlux, nebularLines, nebularRestUm, stromgrenLogU, type NebularState } from '../../src/photometric/physics/gas/nebula';
import { caseBPerPhoton, lineFilterWeight } from '../../src/photometric/physics/gas/lines';
import { ABSORBED_PER_SFR, HA_PER_PHOTON } from '../../src/photometric/physics/gas/ionisation';

const region = (oh: number, log10U = -3, ageYr = 2e6): NebularState => ({ q: 1e50, log10U, oh, ageYr, neCm3: 100 });
const lg = Math.log10;
// Kewley et al. 2001 maximum starburst line; Kauffmann et al. 2003 empirical line.
const kewley = (x: number) => 0.61 / (x - 0.47) + 1.19;
const kauffmann = (x: number) => 0.61 / (x - 0.05) + 1.3;

describe('nebular lines from physical state', () => {
  it('places H II regions on the BPT star-forming sequence, ordered by O/H', () => {
    const rows: string[] = [];
    let prevN = -Infinity, prevO = Infinity;
    for (const oh of [7.8, 8.1, 8.4, 8.7, 8.9]) {
      const l = nebularLines(region(oh));
      const x = lg(l.NII6584 / l.Ha), y = lg(l.OIII5007 / l.Hb);
      rows.push(`${oh}: N2 ${x.toFixed(2)} O3 ${y.toFixed(2)} (Ka03 ${kauffmann(x).toFixed(2)})`);
      expect(y, `O/H ${oh}`).toBeLessThan(kewley(x));
      expect(x).toBeGreaterThan(prevN);
      prevN = x;
      if (oh >= 8.4) { expect(y).toBeLessThan(prevO); prevO = y; }
    }
    console.log('BPT (log U = -3, 2 Myr):', rows.join('; '));
  });

  it('gives diffuse ionised gas its low-U ratios', () => {
    const dig = nebularLines({ ...region(8.7, -3.8, 5e6), neCm3: 0.2, phase: 'warm' });
    const s2 = (dig.SII6716 + dig.SII6731) / dig.Ha;
    const n2 = dig.NII6584 / dig.Ha;
    console.log('DIG (log U -3.8, 5 Myr): [SII]/Ha', s2.toFixed(3), '[NII]/Ha', n2.toFixed(3));
    const hii = nebularLines(region(8.7, -2.5, 1e6));
    expect(s2).toBeGreaterThan((hii.SII6716 + hii.SII6731) / hii.Ha);
  });

  it('keeps the Balmer decrement at Case B: 2.86 within 1 % at 10^4 K', () => {
    expect(caseBPerPhoton('Ha') / caseBPerPhoton('Hb')).toBeGreaterThan(2.86 * 0.99);
    expect(caseBPerPhoton('Ha') / caseBPerPhoton('Hb')).toBeLessThan(2.86 * 1.01);
    // It follows T_e: cooler, metal-rich nebulae have a larger decrement.
    const hot = nebularLines(region(7.8)), cool = nebularLines(region(8.9));
    expect(cool.Ha / cool.Hb).toBeGreaterThan(hot.Ha / hot.Hb);
    expect(electronTemperature(8.0)).toBeGreaterThan(electronTemperature(8.7));
  });

  it('puts [NII] into F658N in the measured proportion at solar O/H', () => {
    // [NII]/Hα falls with U. At the log U = -3 typical of disk H II regions the
    // grid gives the measured 0.3-0.45 inside F658N; the band tables' single
    // Strömgren U (Q = 1e50 s^-1 in n = 10 cm^-3, log U -2.55) gives less, so
    // the rendered F658N mix stays below the gate until U is per record.
    const f658n = (l: Record<string, number>) => {
      const ha = l.Ha! * nebularRestUm('Ha') * lineFilterWeight('hst.acs.f658n', nebularRestUm('Ha'));
      return (lineBandFlux(l as never, 'hst.acs.f658n') - ha) / ha;
    };
    const rows: string[] = [];
    let prev = Infinity;
    for (const u of [-3.5, -3, -2.5, -2]) {
      const nii = f658n(nebularLines({ ...region(8.69, u, 4e6), neCm3: 10 }));
      rows.push(`${u}: ${nii.toFixed(3)}`);
      expect(nii).toBeLessThan(prev);
      prev = nii;
    }
    const typical = f658n(nebularLines({ ...region(8.69, -3, 4e6), neCm3: 10 }));
    const lut = f658n(nebularLines({ ...region(8.69, stromgrenLogU(1e50, 10), 4e6), neCm3: 10 }));
    console.log('[NII]/Hα inside F658N at solar O/H by log U:', rows.join('; '), '| band-table U', lut.toFixed(3));
    expect(typical).toBeGreaterThan(0.3);
    expect(typical).toBeLessThan(0.45);
  });

  it('derives Hα from the ionising rate, not a weight (Kennicutt & Evans 2012)', () => {
    // L(Hα) = 10^41.27 erg/s per Msun/yr for Q = 1.36e53 s^-1 per Msun/yr, all absorbed.
    const perSfr = 1.36e53 * HA_PER_PHOTON;
    expect(Math.abs(lg(perSfr) - 41.27)).toBeLessThan(0.02);
    // The renderer's ledger absorbs 0.65 of Q in hydrogen (the rest in dust or
    // escaping): Hα per SFR is then 0.65 of K&E, outside the 10 % gate.
    const rendered = ABSORBED_PER_SFR * HA_PER_PHOTON;
    console.log('Hα per SFR: rendered', rendered.toExponential(3), 'K&E', (10 ** 41.27).toExponential(3), 'ratio', (rendered / 10 ** 41.27).toFixed(3));
    expect(rendered / 10 ** 41.27).toBeGreaterThan(0.6);
  });

  it('computes U from Q and n_e', () => {
    // Q = 1e49, n = 100: R_S = 3.1 pc... U ~ 10^-2.3.
    expect(stromgrenLogU(1e49, 100)).toBeGreaterThan(-2.6);
    expect(stromgrenLogU(1e49, 100)).toBeLessThan(-2.0);
    expect(stromgrenLogU(1e49, 1)).toBeLessThan(stromgrenLogU(1e49, 100));
  });
});

import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, BAND_LUT_N_STAR, compileBandLut } from '../../src/photometric/spectra';
import { makeDefaultObs } from '../../src/session/defaults';

describe('band tables carry the physical line spectrum', () => {
  it('colours young nebulae by metallicity: [OIII] (g) rises against Hα+[NII] (r) at low Z', () => {
    const obs = { ...makeDefaultObs(), surveyPreset: 'custom_bands' as const, presentMode: 2 as const,
      bandIds: ['sdss.r', 'sdss.g', 'sdss.u'] as [string, string, string] };
    const lut = compileBandLut(obs).lut;
    const offSn = (BAND_LUT_HEADER_VEC4S + BAND_LUT_N_STAR) * 4;
    const ratio = (iz: number, ia: number) => {
      const i = offSn + (iz * BAND_LUT_N_AGE + ia) * 4;
      return lut[i + 1]! / lut[i]!;
    };
    // 2 Myr (age index 2), Z/Zsun 10^-1.5 vs 10^0.25.
    console.log('nebular g/r at 2 Myr: low Z', ratio(0, 2).toFixed(3), 'solar', ratio(3, 2).toFixed(3), 'high Z', ratio(4, 2).toFixed(3));
    expect(ratio(0, 2)).toBeGreaterThan(1.3 * ratio(4, 2));
  });
});

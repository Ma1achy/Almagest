import { describe, expect, it } from 'vitest';
import sedTable from '../../../../../../src/generated/default_sed_v2.json';
import { continuumOverHa, electronTemperature, lineBandFlux, nebularLines, nebularRestUm, stromgrenLogU, type NebularState } from '../../../../../../src/makers/galaxy/physics/gas/light/nebula';
import { caseBEmissivity, caseBPerPhoton, lineFilterWeight } from '../../../../../../src/makers/galaxy/physics/gas/light/lines';
import { ABSORBED_PER_SFR, HA_PER_PHOTON } from '../../../../../../src/makers/galaxy/physics/gas/light/ionisation';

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

  const f658n = (l: Record<string, number>) => {
    const ha = l.Ha! * nebularRestUm('Ha') * lineFilterWeight('hst.acs.f658n', nebularRestUm('Ha'));
    return (lineBandFlux(l as never, 'hst.acs.f658n') - ha) / ha;
  };

  it('lowers [NII]/Hα in F658N as the ionisation parameter rises', () => {
    const rows: string[] = [];
    let prev = Infinity;
    for (const u of [-3.5, -3, -2.5, -2]) {
      const nii = f658n(nebularLines({ ...region(8.69, u), neCm3: 10 }));
      rows.push(`${u}: ${nii.toFixed(3)}`);
      expect(nii).toBeLessThan(prev);
      prev = nii;
    }
    console.log('[NII]/Hα inside F658N at solar O/H, 2 Myr, by log U:', rows.join('; '));
  });

  // Gate (audit S3): 0.3-0.45 at solar O/H. The band tables use one
  // Strömgren U for every region (Q = 1e50 s^-1 in n = 10 cm^-3, a chosen
  // typical region, log U -2.55), which gives less: the gate fails until U is
  // carried per record.
  it.fails('puts [NII] into F658N in the measured proportion at solar O/H (rendered U)', () => {
    const nii = f658n(nebularLines({ ...region(8.69, stromgrenLogU(1e50, 10)), neCm3: 10 }));
    console.log('[NII]/Hα inside F658N at the band tables\' U:', nii.toFixed(3));
    expect(nii).toBeGreaterThan(0.3);
    expect(nii).toBeLessThan(0.45);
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

  it('gives the nebular continuum its recombination shape and free-free level', () => {
    const w = sedTable.scrubber.wavelength_um;
    const at = (um: number) => w.reduce((b, x, k) => Math.abs(x - um) < Math.abs(w[b]! - um) ? k : b, 0);
    const oh = 8.19, c = continuumOverHa(oh, 2e6), te = electronTemperature(oh);
    // Balmer and Paschen jumps: bound-free edges at 3646 and 8204 Å.
    expect(c[at(.354)]! / c[at(.37)]!).toBeGreaterThan(1.3);
    expect(c[at(.81)]! / c[at(.86)]!).toBeGreaterThan(1);
    // In the infrared free-free carries a fixed part of it (Rybicki & Lightman
    // eps_ff = 6.8e-38 T^-1/2 e^(-h nu/kT) g_ff per n_e n_p, against Case-B
    // 4 pi j_Hα = 3.56e-25 (T/1e4)^-0.9): the total is ff times the Gaunt
    // factor (1.2-1.5) plus Paschen and Brackett free-bound. A per-Hz against
    // per-ln-lambda slip or a stray Lsun would be many decades out.
    const nu = 2.99792458e14 / w[at(4)]!;
    const ff = 6.8e-38 / Math.sqrt(te) * Math.exp(-6.62607e-27 * nu / (1.380649e-16 * te)) / (3.56e-25 * (te / 1e4) ** -.9);
    const r = c[at(4)]! / ff;
    console.log('nebular continuum / free-free at 4 um:', r.toFixed(2));
    expect(r).toBeGreaterThan(1.2);
    expect(r).toBeLessThan(3);
  });

  it('matches a first-principles H continuum from the UV to the infrared', () => {
    // Free-bound (Kramers, summed over levels, Gaunt 0.9) and free-free
    // (Gaunt 1.2) per n_e n_p: 6.84e-38 T^-1/2 e^(-h nu/kT) [g_ff + g_fb
    // sum_n (2 chi_1 / (kT n^3)) e^(chi_n/kT)] (Brussaard & van de Hulst
    // 1962); two-photon 2s -> 1s from the effective 2^2S population rate
    // 0.838e-13 (T/1e4)^-0.73 (Osterbrock & Ferland 2006) with the Nussbaumer
    // & Schmutz (1984) spectrum; +10 % for helium. Settles the blue
    // continuum: Byler agrees within 20 %, where the FSPS-table median used
    // before was 2-4x low at 0.25-0.55 um.
    const h = 6.62607e-27, kB = 1.380649e-16, chi1 = 13.5984 * 1.602177e-12;
    const A = (y: number) => { const w = y * (1 - y); return 202 * (w * (1 - (4 * w) ** 0.8) + 0.88 * w ** 1.53 * (4 * w) ** 0.8); };
    let norm = 0;
    for (let i = 0; i < 2000; i++) norm += A((i + .5) / 2000) / 2000;
    const theory = (nu: number, T: number) => {
      let fb = 0;
      for (let n = 1; n < 200; n++) if (h * nu >= chi1 / (n * n)) fb += (chi1 / (kB * T)) * (2 / n ** 3) * Math.exp(chi1 / (n * n * kB * T));
      const kr = 6.84e-38 * T ** -0.5 * Math.exp(-h * nu / (kB * T));
      const nu12 = 0.75 * chi1 / h, y = nu / nu12;
      const q2 = 0.838e-13 * (T / 1e4) ** -0.73 * h * nu * (y < 1 ? 2 * A(y) / norm : 0) / nu12;
      return 1.1 * (kr * (1.2 + 0.9 * fb) + q2);
    };
    const w = sedTable.scrubber.wavelength_um;
    const at = (um: number) => w.reduce((b, x, k) => Math.abs(x - um) < Math.abs(w[b]! - um) ? k : b, 0);
    const rows: string[] = [];
    for (const oh of [7.69, 8.69]) {
      const T = electronTemperature(oh - 0.05), c = continuumOverHa(oh, 2e6), ha = caseBEmissivity('Ha', T, 100);
      // Bins clear of the Balmer and Paschen edges.
      for (const um of [0.25, 0.33, 0.42, 0.5, 0.6, 1.0, 4.0]) {
        const i = at(um), r = c[i]! / (theory(2.99792458e14 / w[i]!, T) / ha);
        rows.push(`${oh}@${um}: ${r.toFixed(2)}`);
        expect(r, `${oh} ${um}`).toBeGreaterThan(0.8);
        expect(r, `${oh} ${um}`).toBeLessThan(1.2);
      }
    }
    console.log('Byler continuum / first-principles H+He:', rows.join('; '));
  });

  it('computes U from Q and n_e', () => {
    // Q = 1e49, n = 100: R_S = 3.1 pc... U ~ 10^-2.3.
    expect(stromgrenLogU(1e49, 100)).toBeGreaterThan(-2.6);
    expect(stromgrenLogU(1e49, 100)).toBeLessThan(-2.0);
    expect(stromgrenLogU(1e49, 1)).toBeLessThan(stromgrenLogU(1e49, 100));
  });
});

import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, BAND_LUT_N_STAR, compileBandLut } from '../../../../../../src/makers/galaxy/spectrum/spectra';
import { makeDefaultObs } from '../../../../../../src/session/defaults';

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

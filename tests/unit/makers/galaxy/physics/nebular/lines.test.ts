import { describe, expect, it } from 'vitest';
import {
  alphaB, alphaEff, caseBEmissivity, caseBPerPhoton, hasNativeCurve, lineFilterWeight, lineRestUm, throughputAt,
} from '../../../../../../src/makers/galaxy/physics/gas/light/lines';
import { REGISTERED_BANDS } from '../../../../../../src/makers/galaxy/spectrum/bands.gen';

describe('Case-B hydrogen lines (Storey & Hummer 1995)', () => {
  it('reproduces the standard 10^4 K, 100 cm^-3 values', () => {
    expect(caseBEmissivity('Hb') / 1.235e-25).toBeCloseTo(1, 3);
    expect(caseBEmissivity('Ha') / caseBEmissivity('Hb')).toBeCloseTo(2.863, 3);
    expect(caseBEmissivity('Hg') / caseBEmissivity('Hb')).toBeCloseTo(0.468, 3);
    expect(alphaB() / 2.585e-13).toBeCloseTo(1, 3);
    // Hα per ionising photon (Osterbrock & Ferland 2006: 1.37e-12 erg).
    expect(caseBPerPhoton('Ha') / 1.37e-12).toBeCloseTo(1, 2);
    // alpha_eff(Hα) = 1.17e-13 cm^3/s at 10^4 K (Osterbrock & Ferland Table 4.4).
    expect(alphaEff('Ha') / 1.17e-13).toBeCloseTo(1, 1);
  });

  it('shifts the decrement with temperature as Case B does', () => {
    const d = (t: number) => caseBEmissivity('Ha', t) / caseBEmissivity('Hb', t);
    // SH95: 3.04 at 5000 K, 2.75 at 20000 K (n_e = 100).
    expect(d(5000)).toBeCloseTo(3.04, 1);
    expect(d(2e4)).toBeCloseTo(2.75, 1);
    expect(d(5000)).toBeGreaterThan(d(1e4));
    expect(alphaB(5000)).toBeGreaterThan(alphaB(1e4));
  });

  it('places the lines at their air wavelengths', () => {
    expect(lineRestUm('Ha')).toBeCloseTo(0.65628, 4);
    expect(lineRestUm('Hb')).toBeCloseTo(0.48613, 4);
    expect(lineRestUm('Paa')).toBeCloseTo(1.8751, 3);
  });
});

describe('line weight in real filters', () => {
  it('has a native curve for every registered band', () => {
    for (const b of REGISTERED_BANDS) expect(hasNativeCurve(b.id), b.id).toBe(true);
  });

  it('reads F658N at the line, matching the SVO curve', () => {
    // T(6563) / integral(T d ln lambda) of HST/ACS_WFC.F658N (the old hand conversion).
    expect(lineFilterWeight('hst.acs.f658n', 0.65628) / (.433927 / .0050488)).toBeCloseTo(1, 2);
    // [NII] 6548 sits on the blue shoulder, 6584 on the plateau.
    const t6548 = throughputAt('hst.acs.f658n', 0.65480);
    const t6584 = throughputAt('hst.acs.f658n', 0.65835);
    expect(t6548 / throughputAt('hst.acs.f658n', 0.65628)).toBeLessThan(0.7);
    expect(t6584 / throughputAt('hst.acs.f658n', 0.65628)).toBeGreaterThan(0.9);
    // A line outside the band contributes nothing.
    expect(lineFilterWeight('hst.acs.f658n', lineRestUm('Hb'))).toBe(0);
  });

  it('follows redshift and line-of-sight velocity', () => {
    // 3000 km/s moves Hα by 66 A, past F658N's red edge.
    const rest = lineFilterWeight('hst.acs.f658n', lineRestUm('Ha'));
    const moving = lineFilterWeight('hst.acs.f658n', lineRestUm('Ha'), 0, 3000);
    expect(moving).toBeLessThan(0.5 * rest);
    expect(lineFilterWeight('hst.acs.f658n', lineRestUm('Ha'), 3000 / 299792.458)).toBeCloseTo(moving, 6);
  });

  it('equals a broad band mean f_nu for a line inside it', () => {
    // A flat-throughput filter of width d ln(lambda) gives f_nu = E / width.
    const w = lineFilterWeight('sdss.r', 0.62);
    expect(w).toBeGreaterThan(1 / 0.4);
    expect(w).toBeLessThan(1 / 0.15);
  });
});

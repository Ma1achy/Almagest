import { describe, expect, it } from 'vitest';
import { grainAlbedo, grainG, grainK } from '../../../../../src/makers/galaxy/physics/dust/grain';
import {
  H, KB, KPC, MEC2_EV, NU_MAX, NU_MIN, PC, RYDBERG, SIGMA_T, SpectralDomainError, integrateLog, nuOfEv, nuOfUm, planck,
} from '../../../../../src/core/light/spectrum-domain';
import {
  ATOMIC, CMB, bethellBergin, breitWheeler, dustOptics, gasCrossSection, kleinNishina, pairOnAtom, photoionisation, photonPairOpacity,
} from '../../../../../src/makers/galaxy/physics/spectrum/opacity';
import {
  freeFreeEmissivity, freeFreeOpacity, freeFreeSlab, gauntFF, plasmaFrequency, plasmaPropagation,
} from '../../../../../src/makers/galaxy/physics/spectrum/freefree';
import { apertureFor, channelTransport, topHat } from '../../../../../src/makers/galaxy/physics/spectrum/band';
import { channelBand } from '../../../../../src/makers/galaxy/physics/spectrum/passband';
import { coEinsteinA, coFrequency, h21OpacityPerColumn, lineExcess, H21, annihilationPhotons } from '../../../../../src/makers/galaxy/physics/spectrum/lines';

const near = (a: number, b: number, rel: number) => expect(Math.abs(a / b - 1), `${a} against ${b}`).toBeLessThan(rel);
/** Ratio of a function just above and just below x. */
const step = (f: (x: number) => number, x: number) => f(x * (1 + 1e-6)) / f(x * (1 - 1e-6));

describe('domain', () => {
  it('refuses outside the physics and accepts both ends', () => {
    const all = [(n: number) => gasCrossSection(n), dustOptics, (n: number) => freeFreeOpacity(n, 8000), (n: number) => photonPairOpacity(n, CMB)];
    for (const f of all) {
      expect(() => f(NU_MIN * 0.99)).toThrow(SpectralDomainError);
      expect(() => f(NU_MAX * 1.01)).toThrow(SpectralDomainError);
      expect(() => f(NaN)).toThrow(SpectralDomainError);
      expect(() => { f(NU_MIN); f(NU_MAX); }).not.toThrow();
    }
    expect(() => topHat(3e12, 1)).toThrow(RangeError);
    expect(() => gauntFF(1e9, 1)).toThrow(RangeError);
    expect(() => bethellBergin(20, 0)).toThrow(RangeError);
  });

  it('is finite and non-negative at every wavelength', () => {
    for (let l = Math.log(NU_MIN) + 1e-9; l < Math.log(NU_MAX); l += 0.15) {
      const nu = Math.exp(l), d = dustOptics(nu), g = gasCrossSection(nu);
      for (const v of [d.k, d.albedo, 1 + d.g, g.total, freeFreeOpacity(nu, 8000), photonPairOpacity(nu, CMB)]) {
        expect(Number.isFinite(v) && v >= 0, `${nu} Hz: ${v}`).toBe(true);
      }
      expect(d.albedo).toBeLessThanOrEqual(1);
    }
  });
});

describe('photoelectric absorption', () => {
  it('has the published threshold values', () => {
    near(photoionisation('HI', 13.6), 6.346e-18, 1e-3);     // Verner et al. 1996 photo.dat, evaluated from the file
    near(photoionisation('HeI', 24.59), 7.435e-18, 1e-3);   // the same file
    near(photoionisation('HeII', 54.42), 6.30e-18 / 4, 0.01);   // Z^-2
    expect(photoionisation('HI', 13.59)).toBe(0);
  });

  it('agrees between two independent fits for hydrogen and helium', () => {
    // Verner et al. 1996 against Bethell & Bergin 2011's H2 + He column.
    for (const e of [200, 400, 700, 1000]) {
      const h2 = 2.85 / 2 * photoionisation('HI', e) + 0.0977 * photoionisation('HeI', e);
      near(h2, bethellBergin(e, 0), 0.25);
    }
  });

  it('gives the standard total at 1 keV', () => {
    // Wilms, Allen & McCray 2000 (astro-ph/0008425) Fig. 1 reads 1.78e-22 cm^2 there, grains included.
    const total = gasCrossSection(nuOfEv(1000)).photo + bethellBergin(1000, 2);
    near(total, 1.78e-22, 0.3);
  });

  it('jumps only at real edges', () => {
    const gas = (e: number) => gasCrossSection(nuOfEv(e)).total;
    for (const e of [30, 50, 1000, 1e4, 2 * MEC2_EV, 1e8]) near(step(gas, e), 1, 0.01);
    near(gas(13.7), 6.2e-18, 0.03);
    expect(gas(13.5)).toBe(0);
  });
});

describe('basis', () => {
  it('admits when a fit is carried past its range', () => {
    const gas = (e: number) => gasCrossSection(nuOfEv(e)).basis;
    expect(gas(20)).toBe('extrapolated');   // metals held flat below 30 eV
    expect(gas(1000)).toBe('measured');
    expect(gas(1.5e4)).toBe('extrapolated');   // E^-3 above 10 keV
    expect(gas(1e6)).toBe('theory');           // all Compton
    const band = (um: number) => channelTransport(topHat(um)).basis;
    expect(band(0.55)).toBe('measured');
    expect(band(0.062)).toBe('extrapolated');
    expect(band(1e4)).toBe('extrapolated');
    // Where dust is a trace, its extrapolation does not taint the band.
    expect(band(1.24e-6)).toBe('theory');
  });
});

describe('Compton scattering and pairs', () => {
  it('meets both limits of Klein-Nishina', () => {
    near(kleinNishina(1), SIGMA_T, 1e-5);
    // The series and the closed form meet at x = 0.01.
    near(step(kleinNishina, 0.01 * MEC2_EV), 1, 1e-5);
    const x = 1e5;   // 3/8 sigma_T / x (ln 2x + 1/2)
    near(kleinNishina(x * MEC2_EV), 3 / 8 * SIGMA_T / x * (Math.log(2 * x) + 0.5), 1e-3);
    near(kleinNishina(MEC2_EV), 0.4307 * SIGMA_T, 2e-3);
  });

  it('makes pairs from 1.022 MeV to the screened limit', () => {
    expect(pairOnAtom(1.02e6, 'H')).toBe(0);
    expect(pairOnAtom(1.1e6, 'H')).toBeGreaterThan(0);
    near(pairOnAtom(1e13, 'H'), 7 / 9 * 1.008 / (6.02214e23 * 63.04), 0.01);
    // A galaxy is clear at 1 GeV: a column of 1e23 is under 1 % deep.
    expect(1e23 * gasCrossSection(nuOfEv(1e9)).total).toBeLessThan(0.01);
  });

  it('absorbs PeV gamma rays on the microwave background as published', () => {
    // Vernetto & Lipari 2016 (arXiv:1608.01587): 0.141 / kpc at 2.2 PeV; 72 kpc at 300 TeV.
    near(photonPairOpacity(nuOfEv(2.2e15), CMB) * KPC, 0.141, 0.01);
    near(1 / (photonPairOpacity(nuOfEv(3e14), CMB) * KPC), 72, 0.02);
    let best = 0, at = 0;
    for (let e = 1e14; e < 1e17; e *= 1.03) { const k = photonPairOpacity(nuOfEv(e), CMB); if (k > best) { best = k; at = e; } }
    near(at, 2.2e15, 0.1);
    expect(photonPairOpacity(nuOfEv(1e12), CMB)).toBe(0);
    expect(breitWheeler(1)).toBe(0);
    let peak = 0;
    for (let s = 1; s < 10; s += 0.01) peak = Math.max(peak, breitWheeler(s));
    near(peak, 0.256 * SIGMA_T, 0.01);
  });
});

describe('dust', () => {
  it('is the renderer\'s grain table, unchanged, from 912 A to 1 mm', () => {
    for (const rV of [3.1, 4, 5.5]) for (let um = 0.0913; um < 999; um *= 1.13) {
      const d = dustOptics(nuOfUm(um), rV);
      // nu to um and back costs a rounding, nothing more.
      near(d.k, grainK(um, rV), 1e-9);
      expect(d.albedo).toBeCloseTo(grainAlbedo(um, rV), 9);
      expect(d.g).toBeCloseTo(grainG(um, rV), 9);
    }
  });

  it('is continuous where sources join', () => {
    for (const um of [0.0912, 1000]) for (const q of ['k', 'g'] as const) {
      near(1 + dustOptics(nuOfUm(um * 1.0005))[q], 1 + dustOptics(nuOfUm(um * 0.9995))[q], 0.01);
    }
    near(dustOptics(nuOfUm(1000.5)).k, dustOptics(nuOfUm(999.5)).k, 0.01);
    for (const e of [30, 800, 1e4]) near(step((x) => dustOptics(nuOfEv(x)).k, e), 1, 0.01);
    near(1 - dustOptics(nuOfEv(500.01)).g, 1 - dustOptics(nuOfEv(499.99)).g, 0.01);
  });

  it('says which values are carried past their source', () => {
    expect(dustOptics(nuOfUm(0.55)).basis).toBe('measured');
    expect(dustOptics(nuOfUm(1e4)).basis).toBe('extrapolated');
    expect(dustOptics(nuOfEv(100)).basis).toBe('extrapolated');
    expect(dustOptics(nuOfEv(2000)).basis).toBe('theory');
  });

  it('scatters X-rays into arcminute halos', () => {
    // 1 - g = theta^2-ish: 6 arcmin at 1 keV is forward to one part in 1e4.
    expect(1 - dustOptics(nuOfEv(1000)).g).toBeLessThan(1e-3);
    near(dustOptics(nuOfEv(1000)).k * dustOptics(nuOfEv(1000)).albedo, 0.15 * 1.0857, 0.01);
  });
});

describe('free-free and plasma', () => {
  it('integrates to the published total Gaunt factor', () => {
    // van Hoof et al. 2014 (arXiv:1407.5048) Table 4: <<g>> = int e^-u <g(u)> du.
    for (const [lg, total] of [[-2, 1.21688], [0, 1.43253], [2, 1.16455]] as const) {
      const T = RYDBERG / KB / 10 ** lg, nuT = KB * T / H;
      near(integrateLog((u) => Math.exp(-u) * gauntFF(u * nuT, T), 1e-7, 60, 1500), total, 0.02);
    }
  });

  it('matches the radio formula and its limits', () => {
    // Mezger & Henderson 1967: tau = 3.28e-7 (T / 1e4)^-1.35 (nu / GHz)^-2.1 EM.
    near(freeFreeOpacity(1e9, 1e4) * PC, 3.28e-7, 0.02);
    const slope = Math.log(freeFreeOpacity(2e9, 1e4) / freeFreeOpacity(1e9, 1e4)) / Math.LN2;
    expect(slope).toBeGreaterThan(-2.16);
    expect(slope).toBeLessThan(-2.08);
    // Kirchhoff: 4 pi j / (4 pi kappa) = B_nu.
    for (const nu of [1e5, 1e9, 1e13, 1e15]) near(freeFreeEmissivity(nu, 8000) / (4 * Math.PI * freeFreeOpacity(nu, 8000)), planck(nu, 8000), 1e-9);
    near(freeFreeSlab(1e6, 8000, 1e4 * PC), planck(1e6, 8000), 1e-6);                       // deep: a blackbody
    near(freeFreeSlab(1e11, 8000, PC) * 4 * Math.PI, freeFreeEmissivity(1e11, 8000) * PC, 1e-4);   // thin: a column
  });

  it('goes dark below the plasma frequency', () => {
    near(plasmaFrequency(1), 8980, 1e-3);
    expect(plasmaPropagation(1e6, 0.03).cutoffPerCm).toBe(0);
    expect(plasmaPropagation(1000, 0.03).cutoffPerCm * PC).toBeGreaterThan(1e6);
  });
});

describe('radio lines', () => {
  it('has the standard 21 cm column and CO coefficients', () => {
    near(1 / (h21OpacityPerColumn(100, 1) * 100), 1.823e18, 0.01);   // N = 1.823e18 Ts int tau dv
    near(coFrequency(1), 115.271e9, 1e-4);
    near(coEinsteinA(1), 7.203e-8, 5e-3);   // LAMDA (Cloudy c25 data/lamda/co@neufeld.dat)
    near(coEinsteinA(2), 6.910e-7, 5e-3);
  });
  it('shows cold gas in absorption against a warmer background', () => {
    expect(lineExcess(H21.nu, 50, planck(H21.nu, 100), 1)).toBeLessThan(0);
    expect(lineExcess(H21.nu, 100, planck(H21.nu, 2.7), 1)).toBeGreaterThan(0);
  });
  it('counts 511 keV photons', () => {
    expect(annihilationPhotons(0)).toBe(2);
    expect(annihilationPhotons(1)).toBe(0.5);   // only the para quarter
  });
});

describe('one band at any wavelength', () => {
  it('keeps the V band as the frame carries it: no gas, free-free or vacuum term that matters', () => {
    const v = channelTransport(topHat(0.55));
    near(v.dust.k, 1, 1e-3);
    expect(v.gas.atomic).toBe(0);
    expect(v.vacuum).toBe(0);
    expect(v.freeFree * 1e6 * PC).toBeLessThan(1e-10);
    expect(v.gas.ionised * 1e21).toBeLessThan(1e-3);
  });
  it('does not let the ionising wing of a filter black out an ultraviolet band', () => {
    const band = channelBand(0.15), t = channelTransport(band);
    // Against the band's own transmission through 1e21 H cm^-2.
    let through = 0, total = 0;
    band.nu.forEach((nu, i) => { total += band.weight[i]!; through += band.weight[i]! * Math.exp(-1e21 * gasCrossSection(nu, ATOMIC).total); });
    near(Math.exp(-1e21 * t.gas.atomic), through / total, 1e-6);
    expect(t.gas.atomic * 1e21).toBeLessThan(0.01);
    // A band wholly past the edge stays opaque.
    expect(channelTransport(topHat(0.05)).gas.atomic).toBeGreaterThan(1e-18);
    expect(channelTransport(topHat(0.05, 0.1)).gas.atomic).toBeGreaterThan(1e-18);
  });
  it('flags a band too wide to be one colour', () => {
    expect(channelTransport(topHat(0.55, 0.1)).spread).toBeLessThan(1.3);
    expect(channelTransport(topHat(0.0912, 0.4)).spread).toBeGreaterThan(100);
    // One band of pure 1.2 A: photoelectric tau of 1e22 H nuclei is small.
    expect(channelTransport(topHat(1.24e-4)).gas.atomic * 1e22).toBeLessThan(0.1);
  });
  it('gives the aperture an ideal view implies', () => {
    near(apertureFor(211061, 1), 53100, 0.01);   // 1 arcsec at 21 cm needs 53 km
  });
});

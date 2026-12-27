import { describe, expect, it } from 'vitest';
import { findScenario } from '../../../../../src/makers/galaxy/presets/index';
import {
  bremsEmissivity, electronLIS, inverseComptonEmissivity, kelnerGamma, nucleonFlux, pionEmissivity, protonLIS, sigmaPi0, synchrotronEmissivity, synchrotronG,
} from '../../../../../src/makers/galaxy/physics/spectrum/cosmic-rays';
import { C, EV, KPC, MEC2, NU_MAX, SIGMA_T, SpectralDomainError, brightnessK, integrateLog, nuOfEv, nuOfUm, planck, thermal } from '../../../../../src/core/light/spectrum-domain';
import { CMB } from '../../../../../src/makers/galaxy/physics/spectrum/opacity';
import { HALO_GAS, haloSoftEmissivity, lineDeficit, spinningDust, xrayBinarySpectrum } from '../../../../../src/makers/galaxy/physics/spectrum/sources';
import { MW_COSMIC_RAYS, bandPower, galaxySpectrum, slabEscape } from '../../../../../src/makers/galaxy/physics/spectrum/galaxy';

const near = (a: number, b: number, rel: number) => expect(Math.abs(a / b - 1), `${a} against ${b}`).toBeLessThan(rel);
/** A narrow electron population about kinetic energy t0 (GeV), and its number density. */
const beam = (t0: number) => {
  const f = (t: number) => Math.exp(-((Math.log(t / t0) / 0.05) ** 2));
  return { f, n: 4 * Math.PI * 1e-4 / C * integrateLog(f, t0 * 0.7, t0 * 1.4, 400) };
};
const gammaRms = (t0: number) => {
  const f = beam(t0).f, g = (t: number) => t * 1e9 * EV / MEC2 + 1;
  return Math.sqrt(integrateLog((t) => f(t) * (g(t) ** 2 - 1), t0 * 0.7, t0 * 1.4, 400) / integrateLog(f, t0 * 0.7, t0 * 1.4, 400));
};

it('sees a black body at T as one at g T, and keeps the total power law', () => {
  const g = 1.3, T = 5000, nu = nuOfUm(.55);
  near(thermal(nu, T, 1, g), g ** 3 * planck(nu / g, T), 1e-12);
  near(thermal(nu, T, (x) => x / nu, g), planck(nu, g * T) / g, 1e-12);
  // Stefan-Boltzmann: pi times the integral over nu is 5.6704e-5 T^4.
  near(Math.PI * integrateLog((x) => thermal(x, T), nuOfUm(1000), nuOfUm(.05), 2000), 5.6704e-5 * T ** 4, 1e-4);
});

describe('electron emission', () => {
  it('loses the exact power to synchrotron light', () => {
    const { f, n } = beam(1), b = 5e-6;
    const p = integrateLog((nu) => synchrotronEmissivity(nu, b, 0, f), 1e2, 1e12, 500);
    near(p, n * 4 / 3 * SIGMA_T * C * gammaRms(1) ** 2 * b * b / (8 * Math.PI), 0.02);
    // Peak of the pitch-angle average: x = 0.2292 (Crusius & Schlickeiser 1986).
    let best = 0, at = 0;
    for (let x = 0.1; x < 0.5; x += 0.001) if (synchrotronG(x) > best) { best = synchrotronG(x); at = x; }
    near(at, 0.2292, 0.02);
  });

  it('loses the exact power to inverse Compton on the microwave background', () => {
    const { f, n } = beam(1);
    const p = integrateLog((nu) => inverseComptonEmissivity(nu, CMB, f), nuOfEv(1), nuOfEv(1e6), 250);
    near(p, n * 4 / 3 * SIGMA_T * C * gammaRms(1) ** 2 * CMB.u, 0.03);
  });

  it('loses one electron energy per radiation length to bremsstrahlung', () => {
    const { f } = beam(1);
    const lost = integrateLog((e) => e * bremsEmissivity(e, f), 1e-5, 1.4, 600) * 1e4 / integrateLog((t) => f(t) * t, 0.7, 1.4, 400);
    near(lost, 1.008 / (6.02214e23 * 63.04) + 0.0977 * 4.0026 / (6.02214e23 * 94.32), 0.01);
  });

  it('fades at low frequency in a plasma (Razin) and stops at the cutoff', () => {
    const vac = synchrotronEmissivity(3e4, 5e-6, 0), ism = synchrotronEmissivity(3e4, 5e-6, 0.03);
    expect(ism).toBeLessThan(0.3 * vac);
    near(synchrotronEmissivity(1e9, 5e-6, 0.03), synchrotronEmissivity(1e9, 5e-6, 0), 1e-3);
    expect(synchrotronEmissivity(1000, 5e-6, 0.03)).toBe(0);
  });

  it('gives the measured brightness of the radio sky at the pole', () => {
    // Haslam 408 MHz (Remazeilles et al. 2014 map) within 10 deg of the poles: 18.6 K north,
    // 20.9 K south. Less 2.7 K CMB and 3-6 K extragalactic (recalled; ARCADE's fit is about
    // 12 K) leaves 10-15 K. The halo is 4 kpc.
    let i = 0;
    for (let j = 0; j < 40; j++) {
      const z = (j + 0.5) * 0.1, b = Math.hypot(5e-6 * Math.exp(-z / 4), 3e-6 * Math.exp(-z));
      i += synchrotronEmissivity(4.08e8, b, 0.02) * (1 - z / 4) * 0.1 * KPC / (4 * Math.PI);
    }
    expect(brightnessK(4.08e8, i)).toBeGreaterThan(8);
    expect(brightnessK(4.08e8, i)).toBeLessThan(15);
  });
});

describe('hadronic gamma rays', () => {
  it('has the pi0 threshold and plateau', () => {
    expect(sigmaPi0(0.27)).toBe(0);
    expect(sigmaPi0(0.3)).toBeGreaterThan(0);
    expect(sigmaPi0(10)).toBeGreaterThan(15e-27);
    expect(kelnerGamma(1, 1)).toBe(0);
  });

  it('stays within 45 % of the emissivity Fermi measures, and errs the way published models do', () => {
    // Casandjian 2015 (arXiv:1506.00047) Table 1: E^2 q per H atom, 1e-24
    // MeV^2 s^-1 sr^-1 MeV^-1, at bin centres in GeV. A known miss: too
    // bright below 0.5 GeV (bremsstrahlung), too faint above 2 GeV.
    const e2q = (e: number) => e * e * (pionEmissivity(e) + bremsEmissivity(e)) * 1e27;
    for (const [e, q] of [[0.525, 2.45], [0.86, 2.39], [2.29, 1.70], [4.8, 1.02], [10, 0.55], [24, 0.31]] as const) near(e2q(e), q, 0.45);
    expect(e2q(0.196) / 1.71).toBeGreaterThan(1.2);
    expect(e2q(10) / 0.55).toBeLessThan(0.8);
    // Abdo et al. 2009 (arXiv:0908.1171): (1.63 +- 0.05)e-26 above 100 MeV.
    const q100 = integrateLog((e) => pionEmissivity(e) + bremsEmissivity(e), 0.1, 100, 80);
    near(q100, 1.63e-26, 0.45);
  });

  it('joins the two proton spectra and ends where Galactic nuclei do', () => {
    near(1.28 * nucleonFlux(100.9), 1.78 * protonLIS(100), 0.25);
    near(electronLIS(100.001), electronLIS(99.999), 1e-3);
    // Above about 1e17 eV no Galactic parent is left: dark because nothing emits.
    const at = (ev: number) => (ev / 1e9) ** 2 * pionEmissivity(ev / 1e9);
    expect(at(1e17)).toBeLessThan(1e-6 * at(1e13));
  });

  it('refuses beyond the domain', () => {
    expect(() => synchrotronEmissivity(NU_MAX * 1.1, 1e-6)).toThrow(SpectralDomainError);
    expect(() => inverseComptonEmissivity(10, CMB)).toThrow(SpectralDomainError);
  });
});

describe('thermal and compact sources', () => {
  it('normalises X-ray binaries to their 2-10 keV luminosity', () => {
    for (const k of ['lmxb', 'hmxb'] as const) near(integrateLog((nu) => xrayBinarySpectrum(nu, k, 1e39), nuOfEv(2e3), nuOfEv(1e4)), 1e39, 1e-3);
  });
  it('reproduces the halo brightness it is defined by, and knows it lacks lines', () => {
    near(haloSoftEmissivity() * HALO_GAS.em * 3.0857e18 / (4 * Math.PI) / (180 / Math.PI) ** 2, 1.5e-12, 1e-3);
    expect(lineDeficit()).toBeGreaterThan(10);
  });
  it('peaks spinning dust at 21 GHz', () => {
    expect(spinningDust(21e9)).toBeGreaterThan(spinningDust(15e9));
    expect(spinningDust(21e9)).toBeGreaterThan(spinningDust(30e9));
  });
});

describe('a whole Milky-Way-like galaxy', () => {
  const nus = Array.from({ length: 160 }, (_, i) => 1e6 * (nuOfEv(1e14) / 1e6) ** (i / 159));
  const params = findScenario('milky_way')!.params;
  const flat = galaxySpectrum(params, nus), falling = galaxySpectrum(params, nus, { ...MW_COSMIC_RAYS, rScaleOuter: 3 });
  const gev = [nuOfEv(1e8), nuOfEv(1e11)] as const;

  it('brackets the published radio and pion luminosities by the unknown outer cosmic-ray disc', () => {
    // Strong et al. 2010 (arXiv:1008.4330) Table 2.
    const sync = [falling, flat].map((s) => bandPower(s, ['synchrotron'], 1e6, 1e11, 'intrinsic'));
    expect(sync[0]!).toBeLessThan(3.72e38); expect(sync[1]!).toBeGreaterThan(1.48e38);
    const pion = [falling, flat].map((s) => bandPower(s, ['pion'], ...gev, 'intrinsic'));
    expect(pion[0]!).toBeLessThan(6.75e38 * 1.1); expect(pion[1]!).toBeGreaterThan(4.79e38);
    expect(pion[1]! / pion[0]!).toBeLessThan(2.5);
  });
  it('is within 30 % of the published starlight and infrared', () => {
    near(bandPower(flat, ['stars'], nuOfEv(0.155), nuOfEv(12.4), 'intrinsic'), 19.6e43, 0.3);
    near(bandPower(flat, ['dust'], nuOfEv(0.00124), nuOfEv(0.41)), 5.2e43, 0.3);
  });
  it('never emits more than it makes', () => {
    for (const c of ['stars', 'synchrotron', 'pion', 'binaries'] as const) flat.power[c].forEach((p, i) => expect(p).toBeLessThanOrEqual(flat.intrinsic[c][i]! * (1 + 1e-9)));
    expect(slabEscape(0)).toBe(1);
    near(slabEscape(100), 1 / 400 * 2, 0.02);
  });
});

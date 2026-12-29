import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BAND_LUT_HEADER_VEC4S as H, BAND_LUT_N_AGE as A, BAND_LUT_N_STAR as N, SURVEY_PRESETS, channelExposure, channelGrainOptics, channelNotes, compileBandLut, hydrogenLineFlux,
} from '../../src/photometric/spectra';
import type { ObsState } from '../../src/photometric/types';
import { grainK } from '../../src/photometric/physics/dust/grain';
import { nuOfUm, umOfNu } from '../../src/photometric/physics/spectrum/domain';
import { freeFreeEmissivity } from '../../src/photometric/physics/spectrum/freefree';
import { CENTRE_UM, channelBand, wavelengthLabel } from '../../src/photometric/physics/spectrum/passband';

const obs = (um: [number, number, number], widths?: ObsState['bandWidths']) => ({
  surveyPreset: 'custom_lambda', bandIds: ['custom_r', 'custom_g', 'custom_b'], bandWavelengthsUm: um, bandWidths: widths,
  bandLabels: ['', '', ''], distanceMpc: 10, redshiftZ: 0, presentMode: 1,
}) as unknown as ObsState;
const near = (a: number, b: number, rel: number) => expect(Math.abs(a / b - 1), `${a} against ${b}`).toBeLessThan(rel);
/** Old starlight, young nebular light and dust light (U = 1) of one channel. */
const light = (o: ObsState, c = 0) => {
  const l = compileBandLut(o).lut;
  return { star: l[4 * (H + 4 * A + A - 3) + c]!, neb: l[4 * (H + N + 4 * A + 2) + c]!, dust: l[4 * (H + 2 * N + 24) + c]! };
};

describe('continuous wavelength', () => {
  it('draws the same light through both quadratures where they meet', () => {
    // The table's own filter ends at 704 um and 0.172 um; the general average takes over.
    for (const um of [703, 0.1725]) {
      const a = light(obs([um * 0.995, um, um])), b = light(obs([um * 1.01, um, um]));
      near(a.star, b.star, 0.06);
      near(a.neb, b.neb, 0.1);
      if (um > 1) near(a.dust, b.dust, 0.08);
    }
  });

  it('follows free-free and Rayleigh-Jeans light past the table', () => {
    const a = light(obs([1e4, 1, 1], [0.01, null, null])), b = light(obs([1e5, 1, 1], [0.01, null, null]));
    near(a.star / b.star, 100, 0.01);
    near(a.neb / b.neb, freeFreeEmissivity(nuOfUm(1e4), 8000) / freeFreeEmissivity(nuOfUm(1e5), 8000), 0.01);
    // Spinning dust makes dust brighter at 1.4 cm than its thermal tail at 3 mm falls to.
    expect(light(obs([1.4e4, 1, 1], [0.1, null, null])).dust).toBeGreaterThan(light(obs([5e3, 1, 1], [0.1, null, null])).dust);
  });

  it('gives a wide top hat the mean of its parts', () => {
    const whole = light(obs([1, 1, 1], [0.8, null, null]));
    const parts = [-0.3, -0.1, 0.1, 0.3].map((d) => light(obs([Math.exp(d), 1, 1], [0.2, null, null])));
    near(whole.star, parts.reduce((s, p) => s + p.star, 0) / 4, 0.01);
    near(whole.neb, parts.reduce((s, p) => s + p.neb, 0) / 4, 0.05);
  });

  it('names the 21 cm line even when redshift takes it out of a filter set on its rest wavelength', () => {
    const o = { ...obs([211061, 0.55, 2600.76], [0.001, null, 0.001]), redshiftZ: 0.023 };
    const [hi, v, co] = channelNotes(o);
    expect(hi!.missingEmission.join()).toMatch(/21 cm hydrogen line \(which redshift 0.023/);
    expect(co!.missingEmission.join()).toMatch(/CO\(1-0\) line/);
    expect(v!.missingEmission).toEqual([]);
  });
  it('draws the 21 cm line with the power of the standard column', () => {
    // N_HI = 1.813e18 int T_B dv for A = 2.8843e-15 /s (the usual 1.823e18 is for the older 2.868e-15): a sheet of N atoms per cm^2 against its brightness temperature, 2 k nu^2 / c^2 T.
    const width = 0.001, [f, optical] = hydrogenLineFlux(obs([211061.14, 0.55, 1], [width, null, null]));
    const N = 1e21, nu = 1.420405751768e9, dv = width * 2.99792458e5, T = N / 1.813e18 / dv;
    const area = 4 * Math.PI * (10 * 3.0856775814913673e24) ** 2;
    // Isotropic: 4 pi times the sheet's surface brightness is its emission per cm^2.
    near(f * 3.631e-29 * area * N / (4 * Math.PI), 2 * 1.380649e-16 * nu ** 2 / 2.99792458e10 ** 2 * T, 0.005);
    expect(optical).toBe(0);
    // Redshift moves it out of a filter this narrow; no registered filter holds it.
    expect(hydrogenLineFlux({ ...obs([211061.14, 1, 1], [width, null, null]), redshiftZ: 0.023 })[0]).toBe(0);
    expect(hydrogenLineFlux({ ...obs([211061.14, 1, 1]), surveyPreset: 'sdss_opt' } as ObsState)).toEqual([0, 0, 0]);
  });
  it('says what is missing instead of drawing it silently', () => {
    const [radio, optical, gamma] = channelNotes(obs([211061, 0.55, 1.24e-9], [0.001, null, 1]));
    expect(radio!.drawn).toBe(true);
    expect(radio!.missingEmission.join()).toMatch(/synchrotron/);
    expect(radio!.missingEmission.join()).not.toMatch(/21 cm/);
    expect(radio!.missingAbsorption.join()).toMatch(/21 cm self-absorption/);
    expect(optical).toMatchObject({ drawn: true, missingEmission: [], missingAbsorption: [], split: 1 });
    expect(gamma!.drawn).toBe(false);
    expect(gamma!.missingEmission).toContain('pion decay');
    const dark = light(obs([1.24e-9, 1, 1], [1, null, null]));
    expect(dark).toEqual({ star: 0, neb: 0, dust: 0 });
    // Every wavelength outside the drawn range names at least one missing source.
    for (let l = Math.log10(CENTRE_UM[0]); l < Math.log10(CENTRE_UM[1]); l += 0.25) {
      const n = channelNotes(obs([10 ** l, 1, 1]))[0]!;
      if (l < -1.5 && l > -14 || l > 3.6) expect(n.missingEmission.length, `1e${l} um`).toBeGreaterThan(0);
    }
  });

  it('warns when a band is too wide for one colour', () => {
    const n = channelNotes(obs([0.55, 0.0912, 2.2], [1.5, 0.4, 0.2]));
    expect(n[0]!.split).toBeGreaterThan(1);
    expect(n[1]!.spread).toBeGreaterThan(50);
    expect(n[2]!.split).toBe(1);
  });

  it('keeps the grain table, and adds gas below 912 A', () => {
    const o = obs([0.67, 0.55, 0.45]);
    compileBandLut(o).kExt.forEach((k, c) => expect(k).toBe(grainK(o.bandWavelengthsUm[c]!)));
    const e = compileBandLut(obs([0.02, 0.55, 1e4]));
    expect(e.kExt[0]).toBeGreaterThan(100);
    expect(e.kExt[2]).toBeLessThan(1e-5);
    expect(channelGrainOptics(obs([0.02, 0.55, 1e4]), [0.02, 0.55, 1e4])[0].albedo).toBeLessThan(0.02);
  });

  it('exposes each channel of a mix to the same disc brightness, and none that is empty', () => {
    const o = obs([211061, 0.55, 1.24e-9], [0.001, null, 1]), lut = compileBandLut(o).lut, x = channelExposure(lut, o);
    near(x[1], 1, 0.01);
    expect(x[0]).toBeGreaterThan(1);
    expect(x[2]).toBe(0);
  });

  it('refuses a filter outside 100 Hz to 1e20 eV', () => {
    for (const um of [5e12, 1e-21, NaN, 0, -1]) expect(() => channelBand(um)).toThrow(RangeError);
    expect(() => channelBand(1e12, 40)).toThrow(RangeError);
    for (const um of CENTRE_UM) for (const f of [1 / 1.22, 1, 1.22]) expect(() => channelBand(um * f)).not.toThrow();
    expect(umOfNu(100)).toBeCloseTo(2.998e12, -10);
    expect([211061, 0.55, 1.24e-9, 2600, 3e8].map(wavelengthLabel)).toEqual(['21.1 cm', '0.55 µm', '1 GeV', '2.6 mm', '300 m']);
  });

  it('leaves the survey presets on their registered filters', () => {
    for (const id of ['sdss_opt', 'jwst_miri'] as const) {
      const p = SURVEY_PRESETS[id], o = { ...obs([1, 1, 1]), surveyPreset: id, bandIds: p.bandIds, bandWavelengthsUm: p.wavelengthsUm } as ObsState;
      expect(channelNotes(o)).toEqual([null, null, null]);
    }
  });
});

describe('march depth of the drawn bands', () => {
  // The WGSL rule, evaluated here: 24 levels, unchanged for every dust band.
  const src = readFileSync('src/shaders/photometric/dust-volume-march.wgsl', 'utf8');
  const levels = (k: number) => {
    const s = Math.max(k / 6, 1);
    return Array.from({ length: 24 }, (_, j) => 0.002 / s * (s > 1 ? 1.5 * s ** (1 / 23) : 1.5) ** j);
  };
  it('is the rule in the shader', () => {
    expect(src).toContain('const DV_BAND_K_DUST: f32 = 6.0;');
    expect(src).toContain('dv_cross_first = 0.002 / s;');
    expect(src).toContain('1.5 * pow(s, 1.0 / 23.0)');
    expect(src.match(/dv_cross_begin\(\);/g)).toHaveLength(2);
    expect(src.match(/m_threshold = dv_cross_level\(0u\);/g)).toHaveLength(2);
  });
  it('starts at the same depth in the most opaque band and still reaches tau_V 22', () => {
    for (const um of [0.0913, 0.15, 0.55, 2.2, 100]) expect(grainK(um)).toBeLessThan(6);
    expect(levels(3)).toEqual(levels(1));
    for (const k of [6, 60, 5600]) {
      expect(levels(k)[0]! * k).toBeCloseTo(0.012, 6);
      near(levels(k)[23]!, 0.002 * 1.5 ** 23, 1e-9);
    }
  });
});

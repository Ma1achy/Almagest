import { expect, it } from 'vitest';
import { makeDefaultObs } from '../../src/session/defaults';
import { compileBandLut, BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, BAND_LUT_N_STAR } from '../../src/photometric/spectra';
import { sampleStarPowerLawLf, fluctuationLuminosity, stellarGpuTable, unresolvedMoment } from '../../src/photometric/scene/stellar-luminosity';
import { instrumentFor, bindCamera } from '../../src/rosse-core/camera-state';
import { detectorUniforms } from '../../src/photometric/observe/detector';
import { defaultCamera } from '../../src/rosse-core/camera';
import { PRESETS, PHYSICAL_CAMERA_PRESETS } from '../../src/photometric/generated/config';

it('removes the bright tail once and leaves the CPU bolometric corrections intact', () => {
  const {lut} = compileBandLut(makeDefaultObs());
  const reference = lut.slice();
  const all = stellarGpuTable(lut, 0);
  const residual = stellarGpuTable(lut, .2);
  const young = BAND_LUT_HEADER_VEC4S * 4 + 3;
  const old = young + (BAND_LUT_N_AGE - 1) * 4;
  expect(unresolvedMoment(1)).toBe(0);
  expect(all[young]).toBeGreaterThan(all[old]!);
  expect(residual[old]).toBeGreaterThan(0);
  expect(residual[old]).toBeLessThan(all[old]!);
  expect(all.slice(old-3,old)).toEqual(reference.slice(old-3,old));
  expect(lut).toEqual(reference);
});

it('uses the ACS stack and responds to aperture, time and sky position', () => {
  const obs = makeDefaultObs();
  const cam = instrumentFor(obs);
  expect(cam).toMatchObject({presetId:'hst_acs', stackCount:4, exposureTimeSec:500});
  const pack = (diameter: number, time: number, latitude: number) => {
    const out = new Float32Array(40);
    detectorUniforms(out, {...cam, apertureDiameterM:diameter, exposureTimeSec:time},
      {...obs,eclipticLatitudeDeg:latitude}, defaultCamera(), PRESETS.spiral, obs.bandWavelengthsUm, 1);
    return out;
  };
  const a = pack(2.4,500,0);
  expect(a[27]).toBe(4);
  expect(pack(1.2,500,0)[17]).toBeCloseTo(a[17]!/4);
  expect(pack(2.4,50,0)[17]).toBeCloseTo(a[17]!/10);
  expect(pack(2.4,500,90)[21]).toBeLessThan(a[21]!);
  expect(PHYSICAL_CAMERA_PRESETS.ideal_space).toMatchObject({
    exposureTimeSec:300, stackCount:1, readNoiseElectrons:0, darkCurrentEPerSec:0,
  });
});

it('bins native HST pixels in a wide flight instead of enlarging each well', () => {
  const obs = makeDefaultObs();
  const camera = {...defaultCamera(512,512),mode:'fly' as const,fovYDeg:55};
  bindCamera(camera, PRESETS.spiral, obs);
  expect(camera.focalLength_mm).toBeCloseTo(instrumentFor(obs).focalLengthM*1000);
  expect(camera.framingCrop).toBeLessThan(.001);
});

it('reproduces the empirical i fluctuation magnitude at fixed g-i', () => {
  for (const gi of [.3, .55, .8]) {
    const i = 1.2;
    const lbar = fluctuationLuminosity(i * 10 ** (-.4 * gi), i);
    expect(4.65 - 2.5 * Math.log10(lbar * 1e6 * i)).toBeCloseTo(-3.48 + 2.48 * gi, 8);
  }
});

it('keeps the evolved DECam continuum near independent solar E-MILES colours', () => {
  const obs = makeDefaultObs();
  const { lut } = compileBandLut({
    ...obs, presentMode: 2, redshiftZ: 0, bandIds: ['decam.z', 'decam.r', 'decam.g'],
  });
  const offset = 4 * (BAND_LUT_HEADER_VEC4S + 3 * BAND_LUT_N_AGE + 20);
  const gr = -2.5 * Math.log10(lut[offset + 2]! / lut[offset + 1]!);
  const rz = -2.5 * Math.log10(lut[offset + 1]! / lut[offset]!);
  expect(Math.abs(gr - .771)).toBeLessThan(.04);
  expect(Math.abs(rz - .612)).toBeLessThan(.04);
});

it('keeps the SDSS r mass anchor across all ages and abundances after the MaStar join', () => {
  const { lut } = compileBandLut({
    ...makeDefaultObs(), presentMode: 2, redshiftZ: 0, bandIds: ['sdss.i', 'sdss.r', 'sdss.g'],
  });
  const start = BAND_LUT_HEADER_VEC4S * 4 + 1;
  for (let i = 0; i < BAND_LUT_N_STAR; i++) {
    expect(lut[start + 4*i]! / lut[start]!).toBeCloseTo(1, 5);
  }
});

it('samples dwarfs through giant and OB tails continuously at fixed age', () => {
  for (const age of [6.5, 10]) {
    const lf = Array.from({length: 1001}, (_, i) => sampleStarPowerLawLf(i / 1000, age));
    expect(lf[0]).toBeGreaterThan(0);
    expect(lf[1000]! / lf[30]!).toBeGreaterThan(1e6);
    expect(lf.every((v, i) => !i || v > lf[i - 1]!)).toBe(true);
  }
  expect(sampleStarPowerLawLf(1, 6.5)).toBeGreaterThan(10 * sampleStarPowerLawLf(1, 10));
});

import { expect, it } from 'vitest';
import { makeDefaultObs } from '../../../../../../src/engine/camera/defaults';
import { compileBandLut, BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, BAND_LUT_N_STAR, observedFluxScale } from '../../../../../../src/makers/galaxy/spectrum/spectra';
import { sampleStarPowerLawLf, fluctuationLuminosity, stellarGpuTable, unresolvedMoment } from '../../../../../../src/makers/galaxy/scene/stellar/luminosity';
import { instrumentFor, bindCamera } from '../../../../../../src/engine/camera/state';
import { detectorUniforms } from '../../../../../../src/engine/camera/observe/detector';
import { defaultCamera } from '../../../../../../src/core/camera/state';
import { PRESETS } from '../../../../../../src/makers/galaxy/presets/galaxies';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../../src/engine/config/physical-cameras.gen';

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

// The tables hold what each filter reads from the full FSPS spectra (5,994 wavelengths): sdss.r is 1 by definition. The
// picture integrates the same spectra on 256 wavelengths, so that a filter can sit at any redshift: that costs up to 1 % in
// r at some ages. Dividing the spectra by their own r on this grid hides it there and puts it in every other band instead
// (rms against the full spectra: i .21 to .29 %, H .15 to .40 %, 2 um .25 to .57 %, far ultraviolet 1.6 to 1.8 %).
it('reads broad bands within 1.5 % of the full-resolution integrals at every age and abundance', async () => {
  const { default: sed } = await import('../../../../../../src/generated/default_sed_v2.json');
  const { REGISTERED_BANDS } = await import('../../../../../../src/makers/galaxy/spectrum/bands.gen');
  for (const [id, worst, typical] of [['sdss.g', .015, .006], ['sdss.r', .01, .005], ['sdss.i', .01, .003], ['euclid.nisp.h', .01, .003], ['jwst.nircam.f200w', .01, .003]] as const) {
    const weights = REGISTERED_BANDS.find(b => b.id === id)!.weights, off: number[] = [];
    sed.bands[id].star_cont_by_z[0]!.forEach((row, z) => row.forEach((full, a) =>
      off.push(weights.reduce((sum, [i, w]) => sum + w * sed.scrubber.star_cont[z]![a]![i]!, 0) / full - 1)));
    expect(Math.max(...off.map(Math.abs)), id).toBeLessThan(worst);
    expect(Math.sqrt(off.reduce((sum, x) => sum + x * x, 0) / off.length), id).toBeLessThan(typical);
  }
});

it('keeps the SDSS r mass anchor across all ages and abundances after the MaStar join', () => {
  const { lut } = compileBandLut({
    ...makeDefaultObs(), presentMode: 2, redshiftZ: 0, bandIds: ['sdss.i', 'sdss.r', 'sdss.g'],
  });
  const start = BAND_LUT_HEADER_VEC4S * 4 + 1, unit = observedFluxScale(makeDefaultObs().distanceMpc, 0);
  for (let i = 0; i < BAND_LUT_N_STAR; i++) expect(Math.abs(lut[start + 4*i]! / unit - 1)).toBeLessThan(.01);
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

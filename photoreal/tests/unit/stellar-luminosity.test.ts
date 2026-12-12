import { expect, it } from 'vitest';
import { makeDefaultObs } from '../../src/session/defaults';
import { compileBandLut, BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE } from '../../src/photometric/spectra';
import { stellarGpuTable, unresolvedMoment } from '../../src/photometric/scene/stellar-luminosity';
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

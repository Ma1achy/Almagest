import { describe, expect, it } from 'vitest';
import { WATER_VAPOUR } from '../../../src/core/physics/matter/vapour';
import type { Fault, Result } from '../../../src/core/result';
import {
  DEFAULT_VISIBLE_BANDS,
  STERADIANS_PER_ARCSEC2,
  adaptFramePicture,
  photonsPerM2SrS,
} from '../../../src/engine/render/camera/capture/input';
import {
  detectorDarkCurrentEPerS,
  effectiveCollectingAreaM2,
} from '../../../src/engine/render/camera/capture/meter';
import { builtInInstrumentRecords, instrumentFromCameraPreset, LENS_DESIGNS } from '../../../src/engine/render/camera/capture/presets';
import type { InstrumentRecord } from '../../../src/engine/render/camera/capture/records';
import { ARCSEC_PER_RADIAN } from '../../../src/engine/render/camera/capture/input';
import { focusBreathingScale } from '../../../src/engine/render/camera/capture/focus';
import { GLARE_FLAG, packGlareParams } from '../../../src/engine/render/camera/picture-layout';
import { instrumentFromFilmId } from '../../../src/engine/render/film/record';
import { runFilmInstrumentWgsl } from '../engine/render/film/wgsl-run';
import { runCameraWgslChain } from '../engine/render/camera/wgsl-chain-run';
import { eyeLimit, seesStar } from '../../../src/observe/eye';
import { GEAR } from '../../../src/observe/gear';
import { makeCalibratedField, instrumentFromGear } from '../../../src/observe/scene';
import { atmosphereFromWeather, observingWeatherFromSample } from '../../../src/observe/weather';
import type { WeatherSample } from '../../../src/makers/land/weather/sky/column';

function unwrap<T, E extends Fault>(result: Result<T, E>): T {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

function clearMountainWeather(): WeatherSample {
  return {
    vapour: WATER_VAPOUR,
    radiusM: 6.371e6,
    giant: false,
    moment: 0n,
    altitudeM: 2200,
    pressurePa: 78000,
    surfacePressurePa: 78000,
    pressureAnomalyPa: 0,
    temperatureK: 278.15,
    surfaceTemperatureK: 278.15,
    groundTemperatureK: 278.15,
    dewPointK: 268.15,
    mixingRatioKgKg: 0.002,
    relativeHumidity: 0.3,
    wind: {
      velocityMS: [3.5, 0, 0],
      meanMS: [3.5, 0, 0],
      gustMS: [1.5, 0, 0],
      eastMS: 3.5,
      northMS: 0,
      upMS: 0,
      speedMS: 3.5,
      speed10mMS: 3.5,
      frictionSpeedMS: 0.2,
      roughnessM: 0.1,
      invObukhovM: 0,
      mixedDepthM: 400,
      unresolvedGustRmsMS: 0.3,
      shearPerS: 0.002,
      seaShare: 0,
      pressureAnomalyPa: 0,
      anticycloneCalm: 0.85,
    },
    sky: {
      sheets: [],
      heaps: { baseM: 1200, depthM: 0, cover: 0, halfWidthM: 300, vigour: 0, streetAlignment: 0, torn: 0, kindName: 'Clear' },
      storm: {
        intensity: 0, baseM: 0, topM: 0, coreHalfWidthM: 0, updraughtMS: 0, shear6kmMS: 0, rotation: 0,
        gustFrontMS: 0, shelfCloud: 0, rollCloud: 0, mammatus: 0, wallCloud: 0, funnelCloud: 0, pileusCap: 0,
        anvilShare: 0, anvilReachM: 0, rainRateMmH: 0, hailIndex: 0, flashRatePerKm2H: 0, kindName: 'Clear',
      },
      precipitation: { kind: 'none', cloudBaseRateMmH: 0, groundRateMmH: 0, cloudBaseM: 1500, showeriness: 0, virga: false },
      fog: { depthM: 0, extinctionPerKm: 0, cause: 'none', intensity: 0, iceShare: 0 },
      upper: { nacreousStrength: 0, noctilucentStrength: 0 },
      dust: { opticalDepth: 0.04, haboobWall: 0, devils: 0, stormActive: false },
      visibilityM: 50000,
      dewIntensity: 0,
      frostIntensity: 0,
      contrailPersistence: 0,
      cloudCoverLow: 0.02,
      cloudCoverMid: 0,
      cloudCoverHigh: 0,
      cloudCoverTotal: 0.02,
      dominantCloudKind: 'Clear',
      activePhenomena: [],
    },
    lift: {
      lclM: 1500,
      lfcM: 2500,
      equilibriumM: 5000,
      capeJKg: 10,
      cinJKg: 10,
      baseTemperatureK: 278.15,
      freezingLevelM: 3200,
      glaciationLevelM: 6000,
    },
    frontalLift: 0,
    warmFrontAheadM: 1e6,
    coldFrontBehindM: 1e6,
    nearestStorm: null,
    solarElevationDeg: -32,
    reasons: ['Clear mountain night'],
  };
}

function meanElectrons(run: ReturnType<typeof runCameraWgslChain>): number {
  let sum = 0;
  let count = 0;
  for (let y = 0; y < run.height; y++) {
    for (let x = 0; x < run.width; x++) {
      const o = (y * run.stride + x) * 4;
      const r = run.afterSensor[o]! * run.sensorConv[0];
      const g = run.afterSensor[o + 1]! * run.sensorConv[1];
      const b = run.afterSensor[o + 2]! * run.sensorConv[2];
      if (r === 0 && g === 0 && b === 0) continue;
      sum += (r + g + b) / 3;
      count++;
    }
  }
  return sum / Math.max(1, count);
}

function once<T>(make: () => T): () => T {
  let made: { value: T } | undefined;
  return () => (made ??= { value: make() }).value;
}

describe('true-picture proof: same field by eye, phone, film, garden telescope and space telescope; focus near to far (WGSL)', () => {
  const skyMag = 21.8;
  const baseField = makeCalibratedField({
    width: 32,
    height: 32,
    pixelScaleArcsec: 1.2,
    skyMagArcsec2: skyMag,
    stars: [
      { id: 'vega-like', xPx: 16, yPx: 16, vMag: 5.5, bv: 0.0 },
      { id: 'solar-like', xPx: 23, yPx: 11, vMag: 9.5, bv: 0.65 },
      { id: 'faint-red', xPx: 9, yPx: 21, vMag: 14.0, bv: 1.4 },
    ],
    nebula: { cxPx: 16, cyPx: 16, radiusPx: 5, peakMagArcsec2: 20.4, colour: [1.4, 0.7, 0.9] },
    seed: 101,
  });

  const records = builtInInstrumentRecords();
  const mountainWeather = observingWeatherFromSample(clearMountainWeather());
  const groundAtmo = atmosphereFromWeather(mountainWeather, DEFAULT_VISIBLE_BANDS, 1.15);
  const groundField = { ...baseField, atmosphere: groundAtmo };

  const phoneRec = { ...instrumentFromGear(GEAR.phone, 30, 1), exposure: { ...records.phone!.exposure, program: 'M' as const, exposureS: 30 } };
  const gardenRec = { ...records['garden-newton']!, exposure: { ...records['garden-newton']!.exposure, exposureS: 30 } };
  const hubbleRec = { ...instrumentFromCameraPreset('hst_acs'), exposure: { ...records.hubble!.exposure, exposureS: 30, stackCount: 1 } };
  const webbRec = { ...instrumentFromCameraPreset('jwst_nircam'), exposure: { ...records.webb!.exposure, exposureS: 30, stackCount: 1 } };

  const photositeArcsec2 = ({ medium, lens }: InstrumentRecord) => medium.kind === 'digital'
    ? (medium.pixelSizeUm * 1e-3 / lens.focalLengthMm * ARCSEC_PER_RADIAN) ** 2 : expect.fail('Compare the pixels of digital cameras.');
  const eye = once(() => runCameraWgslChain(groundField, records.eye!, {}, 1));
  const phone = once(() => runCameraWgslChain(groundField, phoneRec, {}, 1));
  const garden = once(() => runCameraWgslChain(groundField, gardenRec, {}, 1));
  const hubble = once(() => runCameraWgslChain(baseField, hubbleRec, {}, 1));
  const webb = once(() => runCameraWgslChain(baseField, webbRec, {}, 1));

  it('sees with the eye what its limit allows', () => {
    const eyeResult = eye();
    expect(eyeResult.metered.eyePupilMm!).toBeGreaterThan(5.5);
    expect(eyeResult.rgb[2]!).toBeGreaterThanOrEqual(eyeResult.rgb[0]!);
    expect(eyeLimit(skyMag)).toBeGreaterThan(5.8);
    expect(eyeLimit(skyMag)).toBeLessThan(6.8);
    expect(seesStar(skyMag, 5.5).sight).not.toBe('not seen');
    expect(seesStar(skyMag, 14.0).sight).toBe('not seen');
  }, 60000);

  it('gathers light by the area of each opening, on the same field', () => {
    const phoneResult = phone(), gardenTelescope = garden(), hubbleSpace = hubble(), webbSpace = webb();
    const phoneArea = effectiveCollectingAreaM2(phoneRec.lens, phoneResult.metered.fNumber, phoneRec.pupil);
    const gardenArea = effectiveCollectingAreaM2(gardenRec.lens, gardenTelescope.metered.fNumber, gardenRec.pupil);
    const hubbleArea = effectiveCollectingAreaM2(hubbleRec.lens, hubbleSpace.metered.fNumber, hubbleRec.pupil);
    const webbArea = effectiveCollectingAreaM2(webbRec.lens, webbSpace.metered.fNumber, webbRec.pupil);
    expect(gardenArea).toBeGreaterThan(phoneArea * 500);
    expect(hubbleArea).toBeGreaterThan(gardenArea * 150);
    expect(webbArea).toBeGreaterThan(hubbleArea * 4);

    const phoneMeanE = meanElectrons(phoneResult);
    const gardenMeanE = meanElectrons(gardenTelescope);
    const hubbleMeanE = meanElectrons(hubbleSpace);
    // source: 294d406bc, a camera counts by its own photosite, and that of a phone sees some thousand times the sky of a telescope's
    expect(gardenMeanE / photositeArcsec2(gardenRec)).toBeGreaterThan(100 * phoneMeanE / photositeArcsec2(phoneRec));
    expect(hubbleMeanE / photositeArcsec2(hubbleRec)).toBeGreaterThan(8 * gardenMeanE / photositeArcsec2(gardenRec));
  }, 60000);

  it('counts the electrons of an empty sky and their noise', () => {
    const skyField = makeCalibratedField({
      width: 32,
      height: 32,
      pixelScaleArcsec: 1.2,
      skyMagArcsec2: skyMag,
      stars: [],
      seed: 202,
    });
    const hstRecord = instrumentFromCameraPreset('hst_acs');
    const hstShortRec = {
      ...hstRecord,
      exposure: { ...hstRecord.exposure, exposureS: 5, stackCount: 1 },
      medium: hstRecord.medium.kind === 'digital' ? { ...hstRecord.medium, cosmicRatePerCm2S: 0, prnu: 0 } : hstRecord.medium,
    };
    const hstShort = runCameraWgslChain(skyField, hstShortRec, { lensAndStars: false }, 1);
    const gardenShort = runCameraWgslChain(skyField, {
      ...records['garden-newton']!,
      exposure: { ...records['garden-newton']!.exposure, exposureS: 5, stackCount: 1 },
    }, { lensAndStars: false }, 1);
    expect(meanElectrons(hstShort) / photositeArcsec2(hstRecord)).toBeGreaterThan(100 * meanElectrons(gardenShort) / photositeArcsec2(gardenRec));

    const pixelSr = photositeArcsec2(hstRecord) * STERADIANS_PER_ARCSEC2;
    const skyWm2SrG = skyField.radiance[1]!;
    const qeG = hstRecord.medium.kind === 'digital' ? hstRecord.medium.qeByBand[1]! : 0.7;
    const expectedSkyE = photonsPerM2SrS(skyWm2SrG, DEFAULT_VISIBLE_BANDS[1]!.wavelengthUm) * effectiveCollectingAreaM2(hubbleRec.lens, hstShort.metered.fNumber, hubbleRec.pupil) * qeG * pixelSr * 5;
    const darkE = hstRecord.medium.kind === 'digital' ? detectorDarkCurrentEPerS(hstRecord.medium, 10) * 5 : 0;
    const readNoiseE = hstRecord.medium.kind === 'digital' ? hstRecord.medium.readNoiseElectrons : 0;
    const samplesG: number[] = [];
    for (let y = 2; y < 12; y++) {
      for (let x = 2; x < 30; x++) {
        const idx = (y * hstShort.stride + x) * 4 + 1;
        samplesG.push(hstShort.afterSensor[idx]! * hstShort.sensorConv[1]);
      }
    }
    const meanG = samplesG.reduce((s, v) => s + v, 0) / samplesG.length;
    const varianceG = samplesG.reduce((s, v) => s + (v - meanG) ** 2, 0) / samplesG.length;
    const photositesPerPixel = skyField.pixelScaleArcsec ** 2 / photositeArcsec2(hstRecord);
    const expectedSigmaE = Math.sqrt((expectedSkyE + darkE + readNoiseE * readNoiseE) / photositesPerPixel);
    expect(Math.abs(meanG - expectedSkyE) / expectedSkyE).toBeLessThan(0.15);
    expect(Math.abs(Math.sqrt(varianceG) - expectedSigmaE) / expectedSigmaE).toBeLessThan(0.25);
  }, 60000);

  it('blurs by the air on the ground and draws the spikes of each telescope', () => {
    const gardenTelescope = garden(), hubbleSpace = hubble(), webbSpace = webb();
    expect(gardenTelescope.effectiveSeeingArcsec).toBeCloseTo(mountainWeather.seeingArcsec, 2);
    expect(gardenTelescope.telescopeSpikeEnergy).toBeGreaterThan(0);
    expect(hubbleSpace.effectiveSeeingArcsec).toBe(0);
    expect(hubbleSpace.telescopeSpikeEnergy).toBeGreaterThan(0);
    expect(hubbleSpace.afterSensor[(16 * hubbleSpace.stride + 8) * 4]).toBe(0);
    expect(webbSpace.telescopeSpikeEnergy).toBeGreaterThan(0);
  }, 60000);

  it('develops the same field on four films', async () => {
    const filmPortra = await runFilmInstrumentWgsl(groundField, { ...records.portra400!, exposure: { ...records.portra400!.exposure, program: 'M', exposureS: 30, fNumber: 2.0 } });
    const filmCinestill = await runFilmInstrumentWgsl(groundField, { ...records.cinestill800t!, exposure: { ...records.cinestill800t!.exposure, program: 'M', exposureS: 30, fNumber: 2.0 } });
    const filmInstant = await runFilmInstrumentWgsl(groundField, instrumentFromFilmId('instant', { exposureS: 30, developmentMin: 15, presentation: 'image' }));
    const filmPlate = await runFilmInstrumentWgsl(groundField, records['plate-iiia-j']!);
    expect(filmCinestill.stats.halationStrength).toBeGreaterThan(filmPortra.stats.halationStrength * 3);
    expect(filmInstant.stats.effectiveSeconds).toBeLessThan(30);
    expect(filmPlate.rgb[0]).toBe(filmPlate.rgb[1]);
    expect(filmInstant.stats.dyeFraction[0]).toBeGreaterThan(0.8);
  }, 60000);

  it('draws focus from near to far with thin-lens CoC, breathing, bokeh, flash falloff, frame adapter and zero artefacts on an ideal lens (WGSL)', () => {
    const width = 36, height = 18;
    const rgba = new Float32Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4 + 0] = 0.01;
      rgba[i * 4 + 1] = 0.01;
      rgba[i * 4 + 2] = 0.01;
      rgba[i * 4 + 3] = 1.0;
    }
    const depthM = new Float32Array(width * height).fill(Infinity);
    const nearX = 7, midX = 18, farX = 29, row = 9;
    rgba[(row * width + nearX) * 4 + 0] = 3.0;
    depthM[row * width + nearX] = 1.5;
    rgba[(row * width + midX) * 4 + 1] = 3.0;
    depthM[row * width + midX] = 6.0;
    rgba[(row * width + farX) * 4 + 2] = 3.0;
    depthM[row * width + farX] = 40.0;

    const scene = unwrap(adaptFramePicture({
      width,
      height,
      packedRgba: rgba,
      depthM,
      fovYDeg: (height * 85) / 3600,
      seed: 7,
    }));

    const cameraBase = builtInInstrumentRecords().camera50!;
    const rack = (focusDistanceM: number, fNumber = 1.8) => runCameraWgslChain(scene, {
      ...cameraBase,
      focus: { focusDistanceM, fNumber, enableBreathing: false },
      exposure: { ...cameraBase.exposure, program: 'M', exposureS: 1 / 60, fNumber, freezeNoise: true },
    }, { lensAndStars: false }, 1);

    const atNear = rack(1.5);
    const atMid = rack(6.0);
    const atFar = rack(40.0);

    const optic = (cap: typeof atNear, x: number, band: number) => cap.afterOptics[(row * cap.stride + x) * 4 + band]!;
    expect(optic(atNear, nearX, 0)).toBeGreaterThan(optic(atMid, nearX, 0));
    expect(optic(atNear, nearX, 0)).toBeGreaterThan(optic(atFar, nearX, 0));
    expect(optic(atMid, midX, 1)).toBeGreaterThan(optic(atNear, midX, 1));
    expect(optic(atMid, midX, 1)).toBeGreaterThan(optic(atFar, midX, 1));
    expect(optic(atFar, farX, 2)).toBeGreaterThan(optic(atNear, farX, 2));

    expect(focusBreathingScale(1.5, cameraBase.lens.focalLengthMm, cameraBase.lens.breathing)).toBeGreaterThan(1.03);
    expect(focusBreathingScale(Infinity, cameraBase.lens.focalLengthMm, cameraBase.lens.breathing)).toBe(1);

    const glareWide = packGlareParams(
      { ...cameraBase, focus: { focusDistanceM: 40, fNumber: 1.8 } },
      {},
      { width, height, stride: atFar.stride, pixelScaleArcsec: scene.pixelScaleArcsec, fNumber: 1.8, meanRgb: [1, 1, 1], sources: [{ xPx: 18, yPx: 9, depthM: 40, fluxRgb: [100, 100, 100] }] },
    );
    const glareStopped = packGlareParams(
      { ...cameraBase, focus: { focusDistanceM: 40, fNumber: 11 } },
      {},
      { width, height, stride: atFar.stride, pixelScaleArcsec: scene.pixelScaleArcsec, fNumber: 11, meanRgb: [1, 1, 1], sources: [{ xPx: 18, yPx: 9, depthM: 40, fluxRgb: [100, 100, 100] }] },
    );
    expect((new Uint32Array(glareWide.paramsBuffer, 0, 4)[3]! & GLARE_FLAG.starburst)).toBe(0);
    expect((new Uint32Array(glareStopped.paramsBuffer, 0, 4)[3]! & GLARE_FLAG.starburst)).toBe(GLARE_FLAG.starburst);

    const idealRec = { ...builtInInstrumentRecords().ideal!, lens: LENS_DESIGNS.ideal!, focus: { focusDistanceM: 40, fNumber: 11 } };
    const idealRes = runCameraWgslChain(scene, idealRec, {}, 1);
    expect(idealRes.telescopeSpikeEnergy).toBe(0);

    const withFlash = runCameraWgslChain(scene, {
      ...cameraBase,
      focus: { focusDistanceM: 1.5, fNumber: 4, enableBreathing: false },
      flash: { enabled: true, guideNumberM: 24, power: 1, kelvin: 5500, beamHalfAngleDeg: 50, bounce: 0 },
      exposure: { ...cameraBase.exposure, program: 'M', exposureS: 1 / 60, fNumber: 4, freezeNoise: true },
    }, { lensAndStars: false }, 1);
    const withoutFlash = runCameraWgslChain(scene, {
      ...cameraBase,
      focus: { focusDistanceM: 1.5, fNumber: 4, enableBreathing: false },
      exposure: { ...cameraBase.exposure, program: 'M', exposureS: 1 / 60, fNumber: 4, freezeNoise: true },
    }, { lensAndStars: false }, 1);
    expect(optic(withFlash, nearX, 0)).toBeGreaterThan(optic(withoutFlash, nearX, 0) * 1.5);
  });
});

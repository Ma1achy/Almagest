import { describe, expect, it } from 'vitest';
import { planckUm } from '../../../../../../src/core/physics/light/planck';
import { DEFAULT_VISIBLE_BANDS, nmgyArcsec2ToWm2Sr } from '../../../../../../src/engine/render/camera/capture/input';
import { builtInInstrumentRecords, instrumentFromCameraPreset } from '../../../../../../src/engine/render/camera/capture/presets';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';
import { instrumentFromLookId, instrumentFromObsState } from '../../../../../../src/engine/render/camera/graph/record';
import { instrumentFromFilmId } from '../../../../../../src/engine/render/film/record';
import { runFilmInstrumentWgsl } from '../../film/wgsl-run';
import { runCameraWgslChain } from '../wgsl-chain-run';

function makeTestField(width = 32, height = 32, peakWm2Sr = 1.0, bgWm2Sr = 0.02) {
  const radiance = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    radiance[i * 3] = bgWm2Sr;
    radiance[i * 3 + 1] = bgWm2Sr;
    radiance[i * 3 + 2] = bgWm2Sr;
  }
  const cx = width >> 1;
  const cy = height >> 1;
  const base = (cy * width + cx) * 3;
  radiance[base] = peakWm2Sr;
  radiance[base + 1] = peakWm2Sr;
  radiance[base + 2] = peakWm2Sr;
  return { width, height, bands: DEFAULT_VISIBLE_BANDS, radiance, pixelScaleArcsec: 1.0, seed: 42 };
}

function localRingRedExcess(rgb: Uint8Array, width: number, height: number, cx: number, cy: number, rLo: number, rHi: number): number {
  let ringSum = 0;
  let ringCount = 0;
  let bgSum = 0;
  let bgCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const r = Math.hypot(x - cx, y - cy);
      const i = (y * width + x) * 3;
      const rg = rgb[i]! - rgb[i + 1]!;
      if (r >= rLo && r <= rHi) {
        ringSum += rg;
        ringCount++;
      } else if (r >= Math.min(width, height) * 0.45) {
        bgSum += rg;
        bgCount++;
      }
    }
  }
  const ringMean = ringCount > 0 ? ringSum / ringCount : 0;
  const bgMean = bgCount > 0 ? bgSum / bgCount : 0;
  return ringMean - bgMean;
}

describe('unified WGSL camera chain across digital sensors, films, instant prints, plates, surveys, press, radio, X-ray and eye', () => {
  it('reproduces CCD blooming, chip gaps, cosmic rays and deterministic seeded readout on space telescopes via sensor.wgsl', () => {
    const field = makeTestField(32, 32, 5e-3, 1e-7);
    const hstBase = instrumentFromCameraPreset('hst_acs');
    if (hstBase.medium.kind !== 'digital') throw new Error('expected digital medium');
    const hstMedium = hstBase.medium;
    const hst = {
      ...hstBase,
      exposure: { ...hstBase.exposure, exposureS: 1200, stackCount: 1 },
      medium: { ...hstMedium, cosmicRatePerCm2S: 4000, enableBleed: true, bleedStrength: 1.5 },
    };
    const first = runCameraWgslChain(field, hst, {}, 1);
    const second = runCameraWgslChain(field, hst, {}, 1);
    expect(first.rgb).toEqual(second.rgb);
    expect(first.telescopeSpikeEnergy).toBeGreaterThan(0);

    // Chip gap along horizontal centre row is strictly zeroed in sensor.wgsl
    const gapRow = Math.floor(0.5 * 32);
    let gapZeroPixels = 0;
    for (let x = 0; x < 32; x++) {
      const o = (gapRow * first.stride + x) * 4;
      if (first.afterSensor[o] === 0 && first.afterSensor[o + 1] === 0 && first.afterSensor[o + 2] === 0) {
        gapZeroPixels++;
      }
    }
    expect(gapZeroPixels).toBe(32);

    // Vertical CCD bleed raises charge above/below a saturated star compared to bleed off
    const brightNoGapMedium = { ...hstMedium, chipGaps: [], cosmicRatePerCm2S: 0, enableBleed: true, bleedStrength: 1.5 };
    const brightNoGap = {
      ...hst,
      medium: brightNoGapMedium,
      exposure: { ...hst.exposure, freezeNoise: true },
    };
    const withBleed = runCameraWgslChain(field, brightNoGap, { lensAndStars: false }, 1);
    const withoutBleed = runCameraWgslChain(field, { ...brightNoGap, medium: { ...brightNoGapMedium, enableBleed: false, bleedStrength: 0 } }, { lensAndStars: false }, 1);
    const aboveIdx = (15 * withBleed.stride + 16) * 4;
    const centerIdx = (16 * withBleed.stride + 16) * 4;
    const sideIdx = (16 * withBleed.stride + 15) * 4;
    expect(withBleed.afterSensor[aboveIdx]!).toBeGreaterThan(withoutBleed.afterSensor[aboveIdx]! * 2.5);
    expect(withBleed.afterSensor[aboveIdx]!).toBeCloseTo(withBleed.afterSensor[centerIdx]!, 6);
    expect(withBleed.afterSensor[sideIdx]!).toBeCloseTo(withoutBleed.afterSensor[sideIdx]!, 6);

    // Cosmic rays inject bright spikes when rate > 0 vs rate = 0
    const noCosmic = runCameraWgslChain(field, { ...hst, medium: { ...hstMedium, cosmicRatePerCm2S: 0, enableBleed: false } }, { lensAndStars: false }, 1);
    const withCosmic = runCameraWgslChain(field, { ...hst, medium: { ...hstMedium, cosmicRatePerCm2S: 1e6, enableBleed: false } }, { lensAndStars: false }, 1);
    let cosmicSpikes = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        if (x === 16 && y === 16) continue;
        const o = (y * withCosmic.stride + x) * 4;
        if (withCosmic.afterSensor[o]! > noCosmic.afterSensor[o]! + 1e-6) cosmicSpikes++;
      }
    }
    expect(cosmicSpikes).toBeGreaterThan(0);
  });

  it('runs the real FilmPass WGSL for CineStill halation, Portra, instant SX-70 development and IIIa-J plates', async () => {
    const field = makeTestField(32, 32, 80.0, 0.005);
    const records = builtInInstrumentRecords();

    const portraRec = instrumentFromFilmId('portra', { exposureS: 1 / 15, fNumber: 1.8, crop: 15, freezeNoise: true });
    const cineRec = instrumentFromFilmId('cinestill', { exposureS: 1 / 15, fNumber: 1.8, crop: 15, freezeNoise: true });
    const portra = await runFilmInstrumentWgsl(field, portraRec);
    const cinestill = await runFilmInstrumentWgsl(field, cineRec);
    expect(cinestill.stats.halationStrength).toBeGreaterThan(portra.stats.halationStrength * 3);
    const cineHalo = localRingRedExcess(cinestill.rgb, 32, 32, 16, 16, 2, 8);
    const portraHalo = localRingRedExcess(portra.rgb, 32, 32, 16, 16, 2, 8);
    expect(cineHalo).toBeGreaterThan(portraHalo);

    const earlyInstant = instrumentFromFilmId('instant', { exposureS: 1 / 30, developmentMin: 0.4, temperatureC: 21, freezeNoise: true, presentation: 'image' });
    const doneInstant = instrumentFromFilmId('instant', { exposureS: 1 / 30, developmentMin: 15, temperatureC: 21, freezeNoise: true, presentation: 'image' });
    const early = await runFilmInstrumentWgsl(field, earlyInstant);
    const done = await runFilmInstrumentWgsl(field, doneInstant);
    expect(early.stats.veilMeanOd).toBeGreaterThan(done.stats.veilMeanOd * 5);
    expect(done.stats.dyeFraction[0]).toBeGreaterThan(early.stats.dyeFraction[0]);

    const plate = instrumentFromFilmId('iiia_j', { exposureS: 600, freezeNoise: true });
    const platePic = await runFilmInstrumentWgsl(field, plate);
    expect(platePic.stats.halationRadiusUm).toBeGreaterThanOrEqual(1500);
    expect(platePic.rgb[0]).toBe(platePic.rgb[1]);
    expect(platePic.rgb[1]).toBe(platePic.rgb[2]);

    const longTrix = await runFilmInstrumentWgsl(field, {
      ...records.trix400!,
      exposure: { ...records.trix400!.exposure, program: 'M', exposureS: 600, freezeNoise: true },
    });
    expect(longTrix.stats.effectiveSeconds).toBeLessThan(600);
    expect(longTrix.rgb[0]).toBe(longTrix.rgb[1]);
  }, 60000);

  it('handles human eye Purkinje shift in dim light, plus press looks, LOOKS, radio, X-ray and individual stage toggles via WGSL', () => {
    const records = builtInInstrumentRecords();
    const brightDay = makeTestField(16, 16, 1.5, 0.2);
    const dimNight = makeTestField(16, 16, nmgyArcsec2ToWm2Sr(5, DEFAULT_VISIBLE_BANDS[1]), nmgyArcsec2ToWm2Sr(0.5, DEFAULT_VISIBLE_BANDS[1]));

    const eyeDay = runCameraWgslChain(brightDay, records.eye!, { lensAndStars: false }, 1);
    const eyeNight = runCameraWgslChain(dimNight, records.eye!, { lensAndStars: false }, 1);
    expect(eyeNight.metered.eyePupilMm!).toBeGreaterThan(eyeDay.metered.eyePupilMm!);
    expect(eyeNight.rgb[2]!).toBeGreaterThan(eyeNight.rgb[0]!);
    expect(eyeNight.rgb[1]!).toBeLessThan(eyeDay.rgb[1]! * 0.7);

    const noLens = runCameraWgslChain(brightDay, records.hubble!, { lensAndStars: false }, 1);
    expect(noLens.telescopeSpikeEnergy).toBe(0);

    const hstPress = runCameraWgslChain(brightDay, records['hubble-press']!, { lensAndStars: false }, 1);
    const jwstPress = runCameraWgslChain(brightDay, records['webb-press']!, { lensAndStars: false }, 1);
    const galleryLook = runCameraWgslChain(brightDay, instrumentFromLookId('gallery'), { lensAndStars: false }, 1);
    expect(hstPress.rgb.length).toBe(16 * 16 * 3);
    expect(jwstPress.rgb.length).toBe(16 * 16 * 3);
    expect(galleryLook.rgb.length).toBe(16 * 16 * 3);

    const obsState = makeDefaultObs();
    obsState.pressProcessing = true;
    obsState.surveyPreset = 'hst_acs_bvi';
    const fromObsRec = instrumentFromObsState(obsState);
    const fromObs = runCameraWgslChain(brightDay, fromObsRec, { lensAndStars: false }, 1);
    expect(fromObsRec.name).toContain('Hubble');
    expect(fromObs.rgb.length).toBe(16 * 16 * 3);

    const radioUm = 2.14e5;
    const radioBw = 0.15;
    const radioBand = [{ id: 'vla.l', wavelengthUm: radioUm, fractionalBandwidth: radioBw }];
    const radioRad = new Float32Array(16 * 16).fill(planckUm(radioUm, 2.725) * radioUm * radioBw);
    radioRad[8 * 16 + 8] = planckUm(radioUm, 5000) * radioUm * radioBw;
    const radio = runCameraWgslChain(
      { width: 16, height: 16, bands: radioBand, radiance: radioRad, pixelScaleArcsec: 5 },
      { ...records['radio-vla']!, exposure: { ...records['radio-vla']!.exposure, freezeNoise: true } },
      { lensAndStars: false },
      1,
    );
    expect(radio.rgb[(8 * 16 + 8) * 3]!).toBeGreaterThan(radio.rgb[0]!);

    const xrayBands = [
      { id: 'chandra.soft', wavelengthUm: 0.00145, fractionalBandwidth: 0.6 },
      { id: 'chandra.med', wavelengthUm: 0.00078, fractionalBandwidth: 0.5 },
      { id: 'chandra.hard', wavelengthUm: 0.00031, fractionalBandwidth: 0.8 },
    ];
    const xrayRad = new Float32Array(16 * 16 * 3);
    xrayRad[(4 * 16 + 4) * 3 + 0] = 1e-4;
    xrayRad[(4 * 16 + 12) * 3 + 2] = 1e-4;
    const xray = runCameraWgslChain(
      { width: 16, height: 16, bands: xrayBands, radiance: xrayRad, pixelScaleArcsec: 0.5 },
      { ...records['xray-chandra']!, exposure: { ...records['xray-chandra']!.exposure, freezeNoise: true } },
      { lensAndStars: false },
      1,
    );
    expect(xray.afterSensor[(8 * xray.stride + 4) * 4]).toBe(0);
    expect(xray.rgb[(4 * 16 + 4) * 3 + 0]!).toBeGreaterThan(xray.rgb[(4 * 16 + 4) * 3 + 2]!);
    expect(xray.rgb[(4 * 16 + 12) * 3 + 2]!).toBeGreaterThan(xray.rgb[(4 * 16 + 12) * 3 + 0]!);
  });
});

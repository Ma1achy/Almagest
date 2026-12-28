import { describe, expect, it } from 'vitest';
import {
  AUTO_EXPOSURE_HIST_BINS,
  AutoExposureController,
  PHYSICAL_CAMERA_PRESETS,
  computeEffectiveCollectingAreaM2,
  computeMonochromaticFourierPsf,
  computeStarSaturationAndSpikeReach,
  defaultSpikeModeForCameraPreset,
  evaluateDetectorElectronsAndSnr,
  makeDefaultAutoExposureConfig,
  resolveCameraPresetForState,
} from '../../../../../../src/engine/render/camera/optics';
import { SURVEY_PRESETS } from '../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';

export function checkOptics() {
  describe('Iteration 15 Physically Based Camera, Fourier-Optics Pupil PSF & 3D Star Extinction', () => {
    it('Test 1: doubling aperture D halves monochromatic Fourier PSF FWHM and quadruples collected flux', () => {
      const baseCam = {
        ...PHYSICAL_CAMERA_PRESETS.hst_acs,
        wavefrontRmsNm: 0.0,
        seeingFwhmArcsec: 0.0,
        apertureDiameterM: 2.0,
        focalLengthM: 48.0,
        pixelSizeUm: 12.0,
      };
      const doubleCam = {
        ...baseCam,
        apertureDiameterM: 4.0,
      };

      const commonStepArcsec = 0.004;
      const psf1 = computeMonochromaticFourierPsf(baseCam, 0.55, 256, commonStepArcsec);
      const psf2 = computeMonochromaticFourierPsf(doubleCam, 0.55, 256, commonStepArcsec);

      const fwhmRatio = psf2.fwhmArcsec / psf1.fwhmArcsec;
      expect(fwhmRatio).toBeGreaterThan(0.49);
      expect(fwhmRatio).toBeLessThan(0.51);

      const areaRatio =
        computeEffectiveCollectingAreaM2(doubleCam) / computeEffectiveCollectingAreaM2(baseCam);
      expect(areaRatio).toBeCloseTo(4.0, 5);

      const rad1 = evaluateDetectorElectronsAndSnr(baseCam, 12.5, 1);
      const rad2 = evaluateDetectorElectronsAndSnr(doubleCam, 12.5, 1);
      expect(rad2.signalElectrons / rad1.signalElectrons).toBeCloseTo(4.0, 5);
    });

    it('Test 2: doubling exposure time doubles signal electrons and improves sky-limited SNR by sqrt(2)', () => {
      const camT1 = {
        ...PHYSICAL_CAMERA_PRESETS.decals_decam,
        exposureTimeSec: 120.0,
        stackCount: 1,
        readNoiseElectrons: 0.5,
        darkCurrentEPerSec: 0.0,
        skyMagArcsec2: 19.5,
      };
      const camT2 = {
        ...camT1,
        exposureTimeSec: 240.0,
      };

      const r1 = evaluateDetectorElectronsAndSnr(camT1, 0.015, 1, 9.0);
      const r2 = evaluateDetectorElectronsAndSnr(camT2, 0.015, 1, 9.0);

      expect(r2.signalElectrons / r1.signalElectrons).toBeCloseTo(2.0, 6);
      const snrRatio = r2.snr / r1.snr;
      expect(snrRatio).toBeGreaterThan(Math.SQRT2 * 0.985);
      expect(snrRatio).toBeLessThan(Math.SQRT2 * 1.015);
    });

    it('Test 3: full-well saturation, monotonic spike/saturation growth, CCD-only bleed & post-extinction spike disappearance', () => {
      const hstCcd = { ...PHYSICAL_CAMERA_PRESETS.hst_acs, enableSaturationBleed: true };
      const jwstH2rg = { ...PHYSICAL_CAMERA_PRESETS.jwst_nircam, enableSaturationBleed: true };

      const fluxes = [0.2, 5.0, 50.0, 500.0, 5000.0];
      const metrics = fluxes.map((f) => computeStarSaturationAndSpikeReach(hstCcd, f, 0.0, 1.0));

      expect(metrics[0]!.isSaturated).toBe(false);
      expect(metrics[4]!.isSaturated).toBe(true);
      const brightRad = evaluateDetectorElectronsAndSnr(hstCcd, 5000.0, 1, 1.0);
      expect(brightRad.clampedSignalElectronsPerExp).toBeCloseTo(hstCcd.fullWellElectrons, 3);

      for (let i = 1; i < metrics.length; i++) {
        expect(metrics[i]!.visibleSpikeLengthPx).toBeGreaterThanOrEqual(
          metrics[i - 1]!.visibleSpikeLengthPx,
        );
        expect(metrics[i]!.saturationRadiusPx).toBeGreaterThanOrEqual(
          metrics[i - 1]!.saturationRadiusPx,
        );
      }
      expect(metrics[4]!.visibleSpikeLengthPx).toBeGreaterThan(40.0);
      expect(metrics[4]!.bleedColumnLengthPx).toBeGreaterThan(10.0);

      const jwstBright = computeStarSaturationAndSpikeReach(jwstH2rg, 5000.0, 0.0, 1.0);
      expect(jwstBright.isSaturated).toBe(true);
      expect(jwstBright.bleedColumnLengthPx).toBe(0.0);

      const behindThickDust = computeStarSaturationAndSpikeReach(hstCcd, 500.0, 12.0, 1.05);
      expect(behindThickDust.isSaturated).toBe(false);
      expect(behindThickDust.saturationRadiusPx).toBe(0.0);
      expect(behindThickDust.visibleSpikeLengthPx).toBe(0.0);
      expect(behindThickDust.bleedColumnLengthPx).toBe(0.0);
    });

    it('Test 4: meters a new view immediately without star-entry flicker', () => {
      const cfg = {
        ...makeDefaultAutoExposureConfig(),
        enabled: true,
      };
      const ctrl = new AutoExposureController();

      const makeHist = (midBin: number, brightStarEdgeSpikes: number): Uint32Array => {
        const h = new Uint32Array(AUTO_EXPOSURE_HIST_BINS);
        h[0] = 4000;
        for (let b = -3; b <= 3; b++) {
          const idx = Math.min(Math.max(midBin + b, 1), 62);
          h[idx] = (h[idx] ?? 0) + (4 - Math.abs(b)) * 300;
        }
        h[63] = brightStarEdgeSpikes;
        return h;
      };

      const e0 = ctrl.updateFromHistogram(makeHist(24, 0), cfg, 0.48, 1 / 60);
      const starFlickerSeries: number[] = [];
      for (let f = 0; f < 20; f++) {
        const spikes = f % 2 === 0 ? 18 : 0;
        starFlickerSeries.push(ctrl.updateFromHistogram(makeHist(24, spikes), cfg, 0.48, 1 / 60));
      }
      const maxFlickerRel =
        Math.max(...starFlickerSeries.map((v) => Math.abs(v - e0))) / Math.max(e0, 1e-6);
      expect(maxFlickerRel).toBeLessThan(0.015);

      const target = new AutoExposureController().updateFromHistogram(makeHist(36, 0), cfg, .48, 1);
      expect(target).toBeLessThan(e0);
      expect(ctrl.updateFromHistogram(makeHist(36, 0), cfg, .48, 1/240)).toBe(target);
      expect(ctrl.updateFromHistogram(makeHist(24, 0), cfg, .48, 1/12)).toBe(e0);
    });

    it('Test 5: maps every built-in survey preset 1-to-1 to its real telescope camera, diffraction spikes & global focal PSF', () => {
      const expectedMap = [
        ['hst_true_halpha', 'hst_acs', 'hst_4vane'],
        ['phangs_jwst', 'jwst_nircam', 'jwst_6plus2'],
        ['jwst_nircam', 'jwst_nircam', 'jwst_6plus2'],
        ['jwst_miri', 'jwst_miri', 'jwst_6plus2'],
        ['roman_wfi', 'roman_wfi', 'roman_6vane'],
        ['euclid_ero', 'euclid_vis', 'euclid_6vane'],
        ['sdss_opt', 'sdss_2p5m', 'ground_moffat'],
        ['galex_uv', 'galex_uv', 'ground_moffat'],
        ['nir_roman_jwst', 'jwst_nircam', 'jwst_6plus2'],
      ] as const;

      for (const [surveyId, expectedCam, expectedSpike] of expectedMap) {
        const sCfg = SURVEY_PRESETS[surveyId];
        expect(sCfg.defaultSpikeMode).toBe(expectedSpike);
        const camId = resolveCameraPresetForState(undefined, 'mode_a', surveyId, sCfg.defaultSpikeMode, undefined);
        expect(camId).toBe(expectedCam);
        expect(defaultSpikeModeForCameraPreset(camId)).toBe(expectedSpike);
      }
    });
  });
}

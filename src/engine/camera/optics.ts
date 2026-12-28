import type { ObsState } from '../../makers/galaxy/obs';
import { PSF_OUTER_HALF_SPAN_PX } from '../config/psf';
import { AUTO_EXPOSURE_HIST_BINS, AUTO_EXPOSURE_MIN_LOG2, AUTO_EXPOSURE_MAX_LOG2, EXPOSURE } from '../config/exposure';
import { PHYSICAL_CAMERA_PRESETS } from '../config/physical-cameras.gen';
import type { PhysicalCameraPresetId } from '../../makers/galaxy/spectrum/instrument-ids.gen';
import type { DiffractionSpikeMode, ViewSurveyModeId, SurveyPresetId } from '../../makers/galaxy/types';
import { SURVEY_PRESETS } from '../../makers/galaxy/spectrum/survey-presets.gen';
import { HST_PAD_RADIUS, pupilPhaseScale, evaluatePupilSample } from './telescope/pupil';
import { fft1dStrided } from './telescope/transform';
import { broken } from '../../core/result';
import { calibratedPupil } from './stpsf';
import { measurePsfFwhmArcsec } from './telescope/profile';

export {
  PSF_OUTER_HALF_SPAN_PX,
  AUTO_EXPOSURE_HIST_BINS,
  AUTO_EXPOSURE_MIN_LOG2,
  AUTO_EXPOSURE_MAX_LOG2,
  PHYSICAL_CAMERA_PRESETS,
};
export type { PhysicalCameraPresetId };

export type ApertureShape = 'circular' | 'hexagonal_18' | 'megaprime' | 'gaia_rectangular';
export type DetectorArchitecture = 'ideal' | 'ccd' | 'h2rg' | 'cmos_abg' | 'retina' | 'mcp' | 'si_as' | 'h4rg_10' | 'hgcdte' | 'insb' | 'bolometer';
export type ExposureMeteringMode = NonNullable<ObsState['meteringMode']>;
export const METERING_PATTERNS: readonly ExposureMeteringMode[] = ['matrix','centre','spot','highlight'];
export type TonemapOperatorId = 'lupton_asinh' | 'filmic_aces';

export interface SpiderVaneSpec {
  angleDeg: number;
  widthFrac: number;
  offsetFrac?: number;
  halfChord?: boolean;
}

export interface PixelResponseTable {
  um: readonly number[];
  side: readonly number[];
  vertical?: readonly number[];
  corner: readonly number[];
}

export interface ExposureTiming {
  frameSec?: number;
  minSec?: number;
  maxSec?: number;
  overheadSec?: number;
  allowedSec?: readonly number[];
  forbiddenSec?: number;
  programmable?: boolean;
  maxStack?: number;
}

export interface LensBody {
  fNumberRange: readonly [number, number];
  exposureIndex: number;
  exposureIndexRange: readonly [number, number];
}

export interface PhysicalCameraConfig {
  presetId: PhysicalCameraPresetId;
  instrument: string | null;
  group: string;
  spikeMode: DiffractionSpikeMode;
  label: string;
  apertureShape: ApertureShape;
  detectorType: DetectorArchitecture;
  apertureDiameterM: number;
  focalLengthM: number;
  finder?: number;
  primaryFocalLengthM?: number;
  pixelSizeUm: number;
  centralObstructionRatio: number;
  rotatingSpider?: boolean;
  collectingAreaM2?: number;
  vignetting?: { centre: number; edge: number; radiusDeg: number };
  pulseResponse?: Readonly<Record<string, { first: number; widths: readonly number[]; control: 'pulseFuv' | 'pulseNuv' }>>;
  pulseFuv?: number;
  pulseNuv?: number;
  chargeShiftPerElectron?: readonly [number, number];
  spiderVanes: readonly SpiderVaneSpec[];
  mirrorPadCount: number;
  outerPupilRatio?: number;
  stpsf?: 'WFI' | 'NIRCam' | 'MIRI';
  companionInstrument?: string;
  wfiSca?: number;
  wfiFilterUm?: number;
  wfiGrism?: 'GRISM0' | 'GRISM1';
  nircamModule?: 'A' | 'B';
  wavefrontRmsNm: number;
  seeingFwhmArcsec: number;
  /** Wide-angle mirror microroughness / optical scatter aureole energy fraction (Racine 1996 / Sandin 2014). */
  aureoleEnergyFrac: number;
  aureoleCorePx: number;
  exposureTimeSec: number;
  stackCount: number;
  qeBands: [number, number, number];
  gainEPerAdu: number;
  fullWellElectrons: number;
  readNoiseElectrons: number;
  darkCurrentEPerSec: number;
  skyMagArcsec2: number;
  filterFracBandwidth: number;
  enableRealisticOptics: boolean;
  enableSaturationBleed: boolean;
  virtualCamera?: boolean;
  aureoleBeta?: number;
  aureoleOuterArcsec?: number;
  pixelResponse?: PixelResponseTable;
  timing?: ExposureTiming;
  thermal?: { kelvin: number; emissivity: number };
  selectableGain?: { adcMax: number };
  lens?: LensBody;
}

export interface AutoExposureConfig {
  enabled: boolean;
  meteringMode: ExposureMeteringMode;
  lowPercentile: number;
  highPercentile: number;
  targetKeyLuminance: number;
  minExposureMult: number;
  maxExposureMult: number;
  manualExposureMult: number;
}

export function makeDefaultAutoExposureConfig(): AutoExposureConfig {
  return { ...EXPOSURE };
}

export function defaultSpikeModeForCameraPreset(presetId: PhysicalCameraPresetId): DiffractionSpikeMode {
  return PHYSICAL_CAMERA_PRESETS[presetId].spikeMode;
}

export function resolveCameraPresetForState(
  explicitPreset: PhysicalCameraPresetId | undefined,
  viewSurveyMode: ViewSurveyModeId | undefined,
  surveyPreset: SurveyPresetId,
  spikeMode: DiffractionSpikeMode | undefined,
  telescopeOptics: 'off' | 'hst' | 'jwst' | 'roman' | undefined,
): PhysicalCameraPresetId {
  if (viewSurveyMode && viewSurveyMode !== 'mode_a') {
    switch (viewSurveyMode) {
      case 'sdss':
        return 'sdss_2p5m';
      case 'decals':
        return 'decals_decam';
      case 'hst':
        return 'hst_acs';
      case 'jwst':
        return surveyPreset === 'jwst_miri' ? 'jwst_miri' : 'jwst_nircam';
      case 'euclid':
        return 'euclid_vis';
      case 'roman':
        return 'roman_wfi';
      case 'galex':
        return 'galex_uv';
    }
  }
  if (explicitPreset) {
    return explicitPreset;
  }
  if (telescopeOptics === 'off') {
    return 'ideal_space';
  }
  if (telescopeOptics === 'jwst') {
    return surveyPreset === 'jwst_miri' ? 'jwst_miri' : 'jwst_nircam';
  }
  if (telescopeOptics === 'roman') {
    return 'roman_wfi';
  }
  if (telescopeOptics === 'hst') {
    return 'hst_acs';
  }
  if (surveyPreset !== 'custom_bands' && surveyPreset !== 'custom_lambda') {
    const survey = SURVEY_PRESETS[surveyPreset];
    if (survey && (!spikeMode || spikeMode === survey.defaultSpikeMode)) return survey.camera;
  }
  if (spikeMode === 'clean') return 'ideal_space';
  if (spikeMode === 'jwst_6plus2') {
    return 'jwst_nircam';
  }
  if (spikeMode === 'roman_6vane') {
    return 'roman_wfi';
  }
  if (spikeMode === 'euclid_6vane') {
    return 'euclid_vis';
  }
  if (spikeMode === 'ground_moffat') {
    return surveyPreset === 'galex_uv' ? 'galex_uv' : surveyPreset === 'sdss_opt' ? 'sdss_2p5m' : 'decals_decam';
  }
  return 'hst_acs';
}

export function atRotator(cam: PhysicalCameraConfig, degrees = 0): PhysicalCameraConfig {
  if (!cam.rotatingSpider || !Number.isFinite(degrees) || degrees % 360 === 0) return cam;
  return { ...cam, spiderVanes: cam.spiderVanes.map(v => ({ ...v, angleDeg: v.angleDeg - degrees % 360 })) };
}

/** Howland (2002), PMID 12358315. Input diameter in metres, fit radius in mm. */
export function ocularRmsNm(diameterM: number): number {
  return 1000 * 10 ** -1.918 * (diameterM * 500) ** 3.023;
}

export function computeCameraPixelScaleArcsec(cam: Pick<PhysicalCameraConfig, 'focalLengthM' | 'pixelSizeUm'>): number {
  return (206.264806247 * Math.max(cam.pixelSizeUm, 0.2)) / Math.max(cam.focalLengthM * 1000.0, 1e-3);
}

export function computeCameraFRatio(cam: Pick<PhysicalCameraConfig, 'apertureDiameterM' | 'focalLengthM'>): number {
  return Math.max(cam.focalLengthM, 1e-4) / Math.max(cam.apertureDiameterM, 1e-4);
}

// source: pupil area scales as the square of the aperture diameter
export function computeEffectiveCollectingAreaM2(
  cam: Pick<
    PhysicalCameraConfig,
    'apertureShape' | 'apertureDiameterM' | 'centralObstructionRatio' | 'spiderVanes' | 'mirrorPadCount' | 'outerPupilRatio' | 'collectingAreaM2' | 'presetId'
  >,
): number {
  const d = Math.max(cam.apertureDiameterM, 1e-5);
  const r = 0.5 * d;
  const eps = Math.min(Math.max(cam.centralObstructionRatio, 0.0), 0.92);
  if (cam.collectingAreaM2) return cam.collectingAreaM2 * (d / PHYSICAL_CAMERA_PRESETS[cam.presetId].apertureDiameterM) ** 2;
  if (cam.apertureShape === 'hexagonal_18') return 25.4 * (d / 6.5) ** 2;
  // source: Gaia mission §3.3.1
  if (cam.apertureShape === 'gaia_rectangular') return d ** 2 * (.5 / 1.45);
  if (cam.apertureShape === 'megaprime') return 8.0216 * (d / 3.58) ** 2;
  const outer = cam.outerPupilRatio ?? 1;
  const fillShape = outer ** 2 - eps ** 2;
  let vaneAreaFrac = 0;
  for (const v of cam.spiderVanes) {
    const b2 = (v.offsetFrac ?? 0) ** 2;
    const length = Math.sqrt(Math.max(0, outer ** 2 - b2)) - Math.sqrt(Math.max(0, eps ** 2 - b2));
    vaneAreaFrac += (v.halfChord ? 2 : 4) * length * v.widthFrac / Math.PI;
  }
  const padFrac = cam.mirrorPadCount * HST_PAD_RADIUS ** 2;
  const netFill = Math.max(fillShape - vaneAreaFrac - padFrac, 0.05);
  return Math.PI * r * r * netFill;
}

export function fft2dInPlace(re: Float64Array, im: Float64Array, n: number, inverse = false): void {
  for (let y = 0; y < n; y++) {
    fft1dStrided(re, im, y * n, 1, n, inverse);
  }
  const block = Math.min(n, 8);
  const a = new Float64Array(n * block), b = new Float64Array(n * block);
  for (let x = 0; x < n; x += block) {
    for (let y = 0; y < n; y++)
      for (let j = 0; j < block; j++) {
        a[j*n+y] = re[y*n+x+j]!;
        b[j*n+y] = im[y*n+x+j]!;
      }
    for (let j = 0; j < block; j++)
      fft1dStrided(a, b, j*n, 1, n, inverse);
    for (let y = 0; y < n; y++)
      for (let j = 0; j < block; j++) {
        re[y*n+x+j] = a[j*n+y]!;
        im[y*n+x+j] = b[j*n+y]!;
      }
  }
}

export function realTransfer(re: Float64Array, n: number): Float32Array<ArrayBuffer> {
  const im = new Float64Array(n * n);
  for (let y = 0; y < n; y++) {
    const start = y * n;
    for (let x = start; x < start + n; x++) {
      if (re[x] !== 0) {
        fft1dStrided(re, im, start, 1, n, false);
        break;
      }
    }
  }
  const otf = new Float32Array((n / 2 + 1) * n * 2);
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  for (let x = 0; x <= n / 2; x++) {
    for (let y = 0; y < n; y++) {
      a[y] = re[y * n + x]!;
      b[y] = im[y * n + x]!;
    }
    fft1dStrided(a, b, 0, 1, n, false);
    for (let y = 0; y < n; y++) {
      const i = 2 * (x * n + y);
      otf[i] = a[y]!;
      otf[i + 1] = b[y]!;
    }
  }
  return otf;
}

export interface MonochromaticFourierPsfResult {
  gridSize: number;
  angularStepArcsec: number;
  collectingAreaM2: number;
  fwhmArcsec: number;
  psf: Float32Array;
}

export function computeMonochromaticFourierPsf(
  cam: PhysicalCameraConfig,
  wavelengthUm: number,
  gridSize = 256,
  angularStepArcsec?: number,
  pupilSamples = 1,
): MonochromaticFourierPsfResult {
  if ((gridSize & (gridSize - 1)) !== 0 || gridSize < 32) {
    broken(`gridSize must be a power of 2 >= 32, got ${gridSize}`);
  }
  const lamM = Math.max(wavelengthUm, 0.08) * 1e-6;
  const d = Math.max(cam.apertureDiameterM, 1e-5);
  const airyArcsec = (1.028 * (lamM / d) * 206264.806247);
  const dThetaArcsec = angularStepArcsec ?? airyArcsec / 4.5;
  const dThetaRad = Math.max(dThetaArcsec, 1e-6) / 206264.806247;
  const duM = lamM / (gridSize * dThetaRad);

  const n2 = gridSize * gridSize;
  const re = new Float64Array(n2);
  const im = new Float64Array(n2);
  const half = gridSize >> 1;
  let areaGridM2 = 0.0;
  const calibrated = calibratedPupil(cam, wavelengthUm);
  const phasePerUm = (2.0 * Math.PI * (calibrated?.scale ?? pupilPhaseScale(cam))) / Math.max(wavelengthUm, 0.08);

  for (let y = 0; y < gridSize; y++) {
    const uyM = (y - half) * duM;
    const row = y * gridSize;
    for (let x = 0; x < gridSize; x++) {
      const uxM = (x - half) * duM;
      if (Math.hypot(uxM, uyM) > 0.55 * d + 2 * duM) continue;
      const pitch = duM / pupilSamples;
      const index = row + x;
      const sign = ((x + y) & 1) === 0 ? 1 : -1;
      for (let j = 0; j < pupilSamples; j++)
        for (let i = 0; i < pupilSamples; i++) {
          const u = uxM + (i + 0.5 - pupilSamples / 2) * pitch;
          const v = uyM + (j + 0.5 - pupilSamples / 2) * pitch;
          const s = calibrated ? calibrated.sample(u, v) : evaluatePupilSample(cam, u, v, pitch);
          if (s.amp <= 0) continue;
          areaGridM2 += s.amp * s.amp * pitch * pitch;
          const phase = phasePerUm * s.opdUm;
          const amplitude = (sign * s.amp) / (pupilSamples * pupilSamples);
          re[index]! += amplitude * Math.cos(phase);
          im[index]! += amplitude * Math.sin(phase);
        }
    }
  }

  fft2dInPlace(re, im, gridSize, false);

  const seeing = cam.seeingFwhmArcsec > 1e-4;
  if (seeing) {
    for (let i = 0; i < n2; i++) {
      const p = re[i]! * re[i]! + im[i]! * im[i]!;
      re[i] = p;
      im[i] = 0.0;
    }
    fft2dInPlace(re, im, gridSize, false);
    const fwhmPx = cam.seeingFwhmArcsec / dThetaArcsec;
    const sigmaFreq = gridSize / (Math.PI * Math.max(fwhmPx, 0.25));
    for (let fy = 0; fy < gridSize; fy++) {
      const ky = fy <= half ? fy : fy - gridSize;
      const row = fy * gridSize;
      for (let fx = 0; fx < gridSize; fx++) {
        const kx = fx <= half ? fx : fx - gridSize;
        const kr = Math.hypot(kx, ky);
        const otf = Math.exp(-0.5 * Math.pow(kr / Math.max(sigmaFreq, 1e-4), 1.6666667));
        re[row + fx] = re[row + fx]! * otf;
        im[row + fx] = im[row + fx]! * otf;
      }
    }
    fft2dInPlace(re, im, gridSize, true);
  }

  const psf = new Float32Array(n2);
  let totalPower = 0.0;
  for (let i = 0; i < n2; i++) {
    const power = seeing ? Math.max(re[i]!, 0.0) : re[i]! * re[i]! + im[i]! * im[i]!;
    psf[i] = power;
    totalPower += power;
  }
  const scale = totalPower > 0 ? 1.0 / totalPower : 1.0;
  for (let i = 0; i < n2; i++) psf[i] = psf[i]! * scale;

  return {
    gridSize,
    angularStepArcsec: dThetaArcsec,
    collectingAreaM2: areaGridM2 > 0 ? areaGridM2 : computeEffectiveCollectingAreaM2(cam),
    fwhmArcsec: measurePsfFwhmArcsec(psf, gridSize, dThetaArcsec),
    psf,
  };
}

export interface DetectorRadiometryResult {
  collectingAreaM2: number;
  pixelScaleArcsec: number;
  signalElectrons: number;
  skyElectronsPerPx: number;
  darkElectronsPerPx: number;
  readVarianceElectrons2: number;
  noiseSigmaElectrons: number;
  snr: number;
  isSaturated: boolean;
  clampedSignalElectronsPerExp: number;
  excessElectronsPerExp: number;
}

export function evaluateDetectorElectronsAndSnr(
  cam: PhysicalCameraConfig,
  sourceFluxNmgy: number,
  bandIndex: 0 | 1 | 2 = 1,
  aperturePixels = 9.0,
  zeroPoint?: number | null,
): DetectorRadiometryResult {
  const areaM2 = computeEffectiveCollectingAreaM2(cam);
  const pxScale = computeCameraPixelScaleArcsec(cam);
  const pxAreaArcsec2 = pxScale * pxScale;
  const qe = Math.min(Math.max(cam.qeBands[bandIndex] ?? 0.85, 0.005), 1.0);
  const bw = Math.min(Math.max(cam.filterFracBandwidth, 0.02), 0.6);
  const tExp = Math.max(cam.exposureTimeSec, 1e-5);
  const nExp = Math.max(Math.round(cam.stackCount), 1);
  const totalTime = tExp * nExp;

  const PHOTONS_PER_NMGY_S_M2 = 54.7987;
  const nominal = PHYSICAL_CAMERA_PRESETS[cam.presetId];
  const rateFactor = zeroPoint == null ? PHOTONS_PER_NMGY_S_M2 * bw * areaM2 * qe :
    10 ** ((zeroPoint - 22.5) / 2.5) * areaM2 / computeEffectiveCollectingAreaM2(nominal);

  const signalE = Math.max(sourceFluxNmgy, 0.0) * rateFactor * totalTime;
  const skyNmgyPerArcsec2 = Math.pow(10.0, (22.5 - cam.skyMagArcsec2) / 2.5);
  const skyEPerPx = skyNmgyPerArcsec2 * pxAreaArcsec2 * rateFactor * totalTime;
  const darkEPerPx = Math.max(cam.darkCurrentEPerSec, 0.0) * totalTime;
  const readVarPerPx = nExp * cam.readNoiseElectrons * cam.readNoiseElectrons;

  const totalVar =
    signalE + Math.max(aperturePixels, 1.0) * (skyEPerPx + darkEPerPx + readVarPerPx + (cam.detectorType === 'mcp' || cam.detectorType === 'ideal' ? 0 : nExp * cam.gainEPerAdu ** 2 / 12));
  const noiseSigma = Math.sqrt(Math.max(totalVar, 1e-12));
  const snr = signalE / noiseSigma;

  const peakSignalPerExp = (signalE / nExp) * (aperturePixels === 1 ? 1 : 0.28) + (skyEPerPx + darkEPerPx) / nExp;
  const fullWell = cam.detectorType === 'mcp' || cam.detectorType === 'ideal' ? Infinity : Math.max(cam.fullWellElectrons, 100.0);
  const isSaturated = peakSignalPerExp > fullWell;
  const clampedPerExp = Math.min(peakSignalPerExp, fullWell);
  const excessPerExp = Math.max(peakSignalPerExp - fullWell, 0.0);

  return {
    collectingAreaM2: areaM2,
    pixelScaleArcsec: pxScale,
    signalElectrons: signalE,
    skyElectronsPerPx: skyEPerPx,
    darkElectronsPerPx: darkEPerPx,
    readVarianceElectrons2: readVarPerPx,
    noiseSigmaElectrons: noiseSigma,
    snr,
    isSaturated,
    clampedSignalElectronsPerExp: clampedPerExp,
    excessElectronsPerExp: excessPerExp,
  };
}

export interface StarSaturationAndSpikeMetrics {
  postExtinctionFluxNmgy: number;
  peakElectronsPerExp: number;
  isSaturated: boolean;
  saturationRadiusPx: number;
  visibleSpikeLengthPx: number;
  bleedColumnLengthPx: number;
}

export function computeStarSaturationAndSpikeReach(
  cam: PhysicalCameraConfig,
  intrinsicStarFluxNmgy: number,
  tauVLos = 0.0,
  kExtBand = 1.0,
  bandIndex: 0 | 1 | 2 = 1,
): StarSaturationAndSpikeMetrics {
  const trans = Math.exp(-Math.max(tauVLos, 0.0) * Math.max(kExtBand, 0.0));
  const postFlux = Math.max(intrinsicStarFluxNmgy, 0.0) * trans;
  const rad = evaluateDetectorElectronsAndSnr(cam, postFlux, bandIndex, 1.0);
  const nExp = Math.max(Math.round(cam.stackCount), 1);
  const peakPerExp = (rad.signalElectrons / nExp) * 0.28;
  const fullWell = cam.detectorType === 'mcp' || cam.detectorType === 'ideal' ? Infinity : Math.max(cam.fullWellElectrons, 100.0);
  const isSaturated = peakPerExp > fullWell;

  const r0Px = 1.15;
  const satRadiusPx = isSaturated ? r0Px * Math.pow(peakPerExp / fullWell, 1.0 / 2.4) : 0.0;

  const hasVanes = cam.enableRealisticOptics && cam.spiderVanes.length > 0;
  const sigmaPxTotal = Math.sqrt(
    Math.max(rad.skyElectronsPerPx + rad.darkElectronsPerPx + rad.readVarianceElectrons2, 1.0),
  );
  let spikeLenPx = 0.0;
  if (hasVanes && rad.signalElectrons > 0) {
    const vaneEnergyFrac = Math.min(0.014 * cam.spiderVanes.length, 0.075);
    const spikePeakE = rad.signalElectrons * vaneEnergyFrac * 0.12;
    const detectThresh = 2.5 * sigmaPxTotal;
    if (spikePeakE > detectThresh) {
      spikeLenPx = Math.min(2.6 * Math.sqrt(spikePeakE / detectThresh - 1.0), PSF_OUTER_HALF_SPAN_PX);
    }
  }

  const bleedLenPx =
    isSaturated && cam.enableSaturationBleed && cam.detectorType === 'ccd'
      ? Math.min(3.5 * Math.sqrt(rad.excessElectronsPerExp / Math.max(0.02 * fullWell, 1.0)), 280.0)
      : 0.0;

  return {
    postExtinctionFluxNmgy: postFlux,
    peakElectronsPerExp: peakPerExp,
    isSaturated,
    saturationRadiusPx: satRadiusPx,
    visibleSpikeLengthPx: spikeLenPx,
    bleedColumnLengthPx: bleedLenPx,
  };
}

export function computeTargetExposureFromHistogram(
  bins: Uint32Array,
  cfg: AutoExposureConfig,
  baseDisplayGain: number,
): number {
  let activeWeights = 0;
  for (let b = 1; b < AUTO_EXPOSURE_HIST_BINS; b++) {
    activeWeights += bins[b] ?? 0;
  }
  if (activeWeights < 16) {
    return Math.min(Math.max(1.0, cfg.minExposureMult), cfg.maxExposureMult);
  }

  const loTarget = activeWeights * Math.min(Math.max(cfg.lowPercentile, 0.05), 0.90);
  const hiTarget = activeWeights * Math.min(Math.max(cfg.highPercentile, cfg.lowPercentile + 0.05), 0.999);
  const spanLog2 = AUTO_EXPOSURE_MAX_LOG2 - AUTO_EXPOSURE_MIN_LOG2;

  let cum = 0;
  let sumLog2 = 0.0;
  let sumW = 0.0;
  let p98Log2 = AUTO_EXPOSURE_MIN_LOG2;

  for (let b = 1; b < AUTO_EXPOSURE_HIST_BINS; b++) {
    const cnt = bins[b] ?? 0;
    if (cnt === 0) continue;
    const prevCum = cum;
    cum += cnt;
    const tBin = (b - 0.5) / (AUTO_EXPOSURE_HIST_BINS - 1);
    const binLog2 = AUTO_EXPOSURE_MIN_LOG2 + tBin * spanLog2;
    if (prevCum < hiTarget && cum >= hiTarget) {
      p98Log2 = binLog2;
    }
    const segLo = Math.max(prevCum, loTarget);
    const segHi = Math.min(cum, hiTarget);
    if (segHi > segLo) {
      const w = segHi - segLo;
      sumLog2 += w * binLog2;
      sumW += w;
    }
  }

  const meanClippedLog2 = sumW > 0 ? sumLog2 / sumW : -3.0;
  const meteredSceneLum = Math.pow(2.0, 0.72 * meanClippedLog2 + 0.28 * (p98Log2 - 1.8));
  const rawMult =
    cfg.targetKeyLuminance / Math.max(meteredSceneLum * Math.max(baseDisplayGain, 1e-4), 1e-6);
  return Math.min(Math.max(rawMult, cfg.minExposureMult), cfg.maxExposureMult);
}

export class AutoExposureController {
  private currentMult = 1.0;

  get exposureMultiplier(): number { return this.currentMult; }
  get targetMultiplier(): number { return this.currentMult; }

  reset(initialMult = 1.0): void {
    this.currentMult = initialMult;
  }

  updateFromHistogram(
    bins: Uint32Array,
    cfg: AutoExposureConfig,
    baseDisplayGain: number,
    _dtSec: number,
  ): number {
    this.currentMult = cfg.enabled
      ? computeTargetExposureFromHistogram(bins, cfg, baseDisplayGain)
      : cfg.manualExposureMult;
    return this.currentMult;
  }

  stepTowardsTarget(cfg: AutoExposureConfig, _dtSec: number): number {
    if (!cfg.enabled) this.currentMult = cfg.manualExposureMult;
    return this.currentMult;
  }
}

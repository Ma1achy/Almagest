import { observer } from '../../../../core/physics/light/cie';
import { REC709_LUMA } from '../../../../core/physics/light/srgb.twin';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { CandelaPerM2, Pixels, Seconds } from '../../../../core/units';
import type { PhysicalCameraConfig } from '../../../run/config/camera';
import { trackedSeconds } from '../../../../makers/cosmos/galaxy/spectrum/film-device';
import { pupilDiameterMm } from '../lens/eye/vision';
import { exposureLimits, shutter } from '../meter/exposure';
import { computeEffectiveCollectingAreaM2 } from '../telescope/optics/pupil';
import { traceLensGhosts } from './flare';
import { depthOfFieldRangeM, focusBreathingScale } from './focus';
import {
  ARCSEC_PER_RADIAN,
  PHOTOPIC_LM_PER_W,
  STERADIANS_PER_ARCSEC2,
  clampRange as clamp,
  photonsPerM2SrS,
  validateLightPicture,
  type CaptureFault,
  type LightBand,
  type LinearLightPicture,
} from './input';
import type {
  CameraStageSwitches,
  DetectorRecord,
  ExposureControlRecord,
  InstrumentRecord,
  LensDesignRecord,
  TelescopePupilRecord,
  ToneRecipeRecord,
} from './records';

const MIDDLE_GREY_LINEAR = 0.18;
const ADULT_YEARS = 28;

function bandLuminanceWeights(bands: readonly LightBand[]): number[] {
  return bands.map(band => Math.max(0.05, observer(band.wavelengthUm * 1000)[1]) * PHOTOPIC_LM_PER_W);
}

export interface MeteredExposure {
  readonly exposureS: Seconds;
  readonly fNumber: number;
  readonly iso: number;
  readonly stackCount: number;
  readonly sceneLuminanceCdM2: CandelaPerM2;
  readonly ev100: number;
  readonly eyePupilMm?: number;
}

export interface FilmTelemetryStats {
  readonly stockId: string;
  readonly effectiveSeconds: Seconds;
  readonly halationRadiusUm: number;
  readonly halationStrength: number;
  readonly veilMeanOd: number;
  readonly dyeFraction: readonly [number, number, number];
  readonly meteredFNumber: number;
  readonly meteredSeconds: Seconds;
  readonly meteredStatus: number;
}

export interface SensorBudgetStats {
  readonly collectingAreaM2: number;
  readonly meanSignalE: number;
  readonly peakSignalE: number;
  readonly darkEPerPixel: number;
  readonly readNoiseE: number;
  readonly fullWellE: number;
  readonly gapCount: number;
}

export interface CaptureSummaryStats {
  readonly focus: {
    readonly focusDistanceM: number;
    readonly fNumber: number;
    readonly hyperfocalDistanceM: number;
    readonly nearSharpM: number;
    readonly farSharpM: number;
    readonly breathingScale: number;
  };
  readonly flare: {
    readonly ghostCount: number;
  };
  readonly sensor?: SensorBudgetStats;
  readonly film?: FilmTelemetryStats;
  readonly tone: {
    readonly whiteLevel: number;
    readonly scotopicShare: number;
  };
}

export interface CaptureSummary {
  readonly width: Pixels;
  readonly height: Pixels;
  readonly instrumentId: string;
  readonly instrumentName: string;
  readonly metered: MeteredExposure;
  readonly stats: CaptureSummaryStats;
}

export interface CapturedPicture {
  readonly width: Pixels;
  readonly height: Pixels;
  readonly instrumentId: string;
  readonly instrumentName: string;
  readonly rgb: Uint8Array;
  readonly linearRgb: Float32Array;
  readonly metered: MeteredExposure;
  readonly stats: CaptureSummaryStats;
}

export type CameraPassExecutor = (
  input: LinearLightPicture,
  instrument: InstrumentRecord,
  options: CaptureOptions,
) => Promise<Result<CapturedPicture, CaptureFault>>;

export interface CaptureOptions {
  readonly seed?: number;
  readonly stages?: CameraStageSwitches;
  readonly runPass?: CameraPassExecutor;
}

export function validateInstrumentRecord(instrument: InstrumentRecord): Result<void, CaptureFault> {
  if (!(instrument.lens.focalLengthMm > 0 && Number.isFinite(instrument.lens.focalLengthMm))) {
    return failed({ kind: 'invalid-instrument', why: 'Lens focalLengthMm must be positive and finite.' });
  }
  const [fLo, fHi] = instrument.lens.fNumberRange;
  if (!(fLo > 0 && fHi >= fLo && Number.isFinite(fLo) && Number.isFinite(fHi))) {
    return failed({ kind: 'invalid-instrument', why: 'Lens fNumberRange must be positive and nondecreasing.' });
  }
  if (!(instrument.exposure.exposureS > 0 && Number.isFinite(instrument.exposure.exposureS))) {
    return failed({ kind: 'invalid-instrument', why: 'Exposure time must be positive and finite.' });
  }
  return succeeded(undefined);
}

export function effectiveCollectingAreaM2(lens: LensDesignRecord, fNumber: number, pupil?: TelescopePupilRecord): number {
  if (pupil) {
    if (pupil.collectingAreaM2 && pupil.collectingAreaM2 > 0 && !pupil.presetId) return pupil.collectingAreaM2;
    return computeEffectiveCollectingAreaM2({
      presetId: pupil.presetId ?? 'ideal_space',
      apertureShape: pupil.apertureShape,
      apertureDiameterM: pupil.apertureDiameterM,
      centralObstructionRatio: pupil.centralObstructionRatio,
      spiderVanes: [...pupil.spiderVanes],
      mirrorPadCount: pupil.mirrorPadCount,
      outerPupilRatio: pupil.outerPupilRatio,
      collectingAreaM2: pupil.presetId ? pupil.collectingAreaM2 : undefined,
    });
  }
  const diameterM = (lens.focalLengthMm * 1e-3) / Math.max(fNumber, 0.5);
  return Math.PI * 0.25 * diameterM * diameterM;
}

export function detectorDarkCurrentEPerS(detector: DetectorRecord, ambientC = 10): number {
  if (!(detector.darkCurrentEPerSec > 0)) return 0;
  const tempC = detector.cooledC ?? ambientC + 8;
  return detector.darkCurrentEPerSec * Math.pow(2, (tempC - detector.darkRefC) / Math.max(1, detector.darkDoublesC));
}

export function vignettingTransmission(
  x: number,
  y: number,
  width: Pixels,
  height: Pixels,
  lens: LensDesignRecord,
): number {
  if (!(lens.vignettingStops > 0)) return 1;
  const cx = (width - 1) * 0.5;
  const cy = (height - 1) * 0.5;
  const corner = Math.max(1, Math.hypot(cx, cy));
  const rFrac = Math.hypot(x - cx, y - cy) / corner;
  const cos4 = 1 / Math.pow(1 + 0.12 * rFrac * rFrac, 2);
  const barrel = Math.pow(2, -lens.vignettingStops * rFrac * rFrac * rFrac);
  return clamp(cos4 * barrel, 0.05, 1);
}

export function estimateLuminanceCdM2(
  radianceWm2Sr: Float32Array,
  width: Pixels,
  height: Pixels,
  bands: readonly LightBand[],
  metering: ExposureControlRecord['metering'],
): { readonly meteredCdM2: CandelaPerM2; readonly p98CdM2: CandelaPerM2; readonly meanCdM2: CandelaPerM2; readonly adaptingCdM2: CandelaPerM2 } {
  const bandCount = bands.length;
  const pixelCount = width * height;
  const vWeights = bandLuminanceWeights(bands);
  const cx = (width - 1) * 0.5;
  const cy = (height - 1) * 0.5;
  const diag = Math.max(1, Math.hypot(cx, cy));

  const values = new Float64Array(pixelCount);
  let weightedSum = 0;
  let weightTotal = 0;
  let plainSum = 0;

  for (let i = 0; i < pixelCount; i++) {
    const base = i * bandCount;
    let cd = 0;
    for (let b = 0; b < bandCount; b++) cd += radianceWm2Sr[base + b]! * vWeights[b]!;
    values[i] = cd;
    plainSum += cd;
  }

  const sorted = Float64Array.from(values).sort();
  const p98CdM2 = sorted[Math.min(pixelCount - 1, Math.floor(pixelCount * 0.98))]!;
  const meterCap = metering === 'highlight' || metering === 'spot' ? Infinity : Math.max(p98CdM2, 1e-9);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const cd = values[idx]!;
      const capped = Math.min(cd, meterCap);
      const rFrac = Math.hypot(x - cx, y - cy) / diag;
      let w = 1;
      if (metering === 'centre') w = Math.exp(-3.2 * rFrac * rFrac);
      else if (metering === 'spot') w = rFrac <= 0.14 ? 1 : 0.02;
      else if (metering === 'highlight') w = 1 + 4 * cd;
      weightedSum += capped * w;
      weightTotal += w;
    }
  }
  const loIdx = Math.floor(pixelCount * 0.05);
  const hiIdx = Math.max(loIdx + 1, Math.floor(pixelCount * 0.95));
  let logSum = 0;
  for (let i = loIdx; i < hiIdx; i++) logSum += Math.log(Math.max(1e-9, sorted[i]!));
  const adaptingCdM2 = Math.exp(logSum / Math.max(1, hiIdx - loIdx));
  const meanCdM2 = plainSum / Math.max(1, pixelCount);
  const meteredCdM2 = metering === 'highlight'
    ? Math.max(p98CdM2 * 0.28, weightedSum / Math.max(1e-12, weightTotal))
    : weightedSum / Math.max(1e-12, weightTotal);
  return { meteredCdM2, p98CdM2, meanCdM2, adaptingCdM2 };
}

const LONGEST_S: Seconds = 30;
// source: e0d9805e3 src/engine/renderer.ts, a camera on its stand keeps the shutter open this long; film-device.ts for how long each film is left open to the sky
const LONGEST_ON_STAND_S: Seconds = 1200;
const longestS = ({ medium, mount }: InstrumentRecord): Seconds =>
  medium.kind === 'film' ? Math.max(LONGEST_ON_STAND_S, trackedSeconds(medium.stockId)) : mount.kind === 'fixed' && !mount.handHeldJitterArcsec ? LONGEST_ON_STAND_S : LONGEST_S;

export function wantedExposure(instrument: InstrumentRecord, meteredCdM2: CandelaPerM2): Pick<MeteredExposure, 'exposureS' | 'fNumber' | 'iso' | 'stackCount'> {
  const { exposure, lens, medium } = instrument, L = Math.max(1e-9, meteredCdM2);
  const longest = longestS(instrument);
  const compScale = Math.pow(2, exposure.compensationEv ?? 0);
  const [fLo, fHi] = lens.fNumberRange;
  let fNumber = clamp(exposure.fNumber, fLo, fHi);
  let iso = Math.max(1, exposure.iso);
  let exposureS = Math.max(1e-6, exposure.exposureS);
  const stackCount = Math.max(1, Math.round(exposure.stackCount));

  if (exposure.program !== 'M' && exposure.program !== 'replay') {
    const targetLuminance = L / compScale;
    const rate = (targetLuminance * iso) / 12.5;
    if (exposure.program === 'Tv') {
      fNumber = clamp(Math.sqrt(Math.max(1e-9, rate * exposureS)), fLo, fHi);
    } else if (exposure.program === 'Av') {
      exposureS = clamp((fNumber * fNumber) / Math.max(1e-9, rate), 1 / 8000, longest);
    } else {
      fNumber = clamp(Math.sqrt(Math.max(1e-9, rate * (1 / 60))), fLo, fHi);
      exposureS = clamp((fNumber * fNumber) / Math.max(1e-9, rate), 1 / 8000, longest);
      if (exposure.program === 'Auto' && exposureS >= 1 / 15 && medium.kind === 'digital') {
        const neededIso = (12.5 * fNumber * fNumber) / Math.max(1e-9, targetLuminance * (1 / 15));
        iso = clamp(neededIso, 100, 6400);
        exposureS = clamp((fNumber * fNumber) / Math.max(1e-9, (targetLuminance * iso) / 12.5), 1 / 8000, longest);
      }
    }
    if (medium.kind === 'digital' && medium.timing) {
      const dummy = { exposureTimeSec: exposure.exposureS, detectorType: medium.architecture, timing: medium.timing } as PhysicalCameraConfig;
      const limits = exposureLimits(dummy);
      exposureS = shutter(dummy, clamp(exposureS, limits.min, limits.max));
    }
  }

  return { exposureS, fNumber, iso, stackCount };
}

export function meterInstrumentExposure(
  radianceWm2Sr: Float32Array,
  width: Pixels,
  height: Pixels,
  bands: readonly LightBand[],
  instrument: InstrumentRecord,
): MeteredExposure {
  const { exposure, medium } = instrument;
  const reading = estimateLuminanceCdM2(radianceWm2Sr, width, height, bands, exposure.metering);
  const L = Math.max(1e-9, reading.meteredCdM2);
  const ev100 = Math.log2((L * 100) / 12.5);
  if (medium.kind === 'eye') {
    const pupilMm = pupilDiameterMm(reading.meanCdM2, ADULT_YEARS);
    return {
      exposureS: 1 / 15,
      fNumber: 17 / Math.max(2, pupilMm),
      iso: 100,
      stackCount: 1,
      sceneLuminanceCdM2: reading.adaptingCdM2,
      ev100: Math.log2((Math.max(1e-9, reading.adaptingCdM2) * 100) / 12.5),
      eyePupilMm: pupilMm,
    };
  }

  return { ...wantedExposure(instrument, L), sceneLuminanceCdM2: reading.meteredCdM2, ev100 };
}

function percentile(values: Float64Array, p: number): number {
  if (!values.length) return 0;
  const sorted = Float64Array.from(values).sort();
  return sorted[clamp(Math.floor((sorted.length - 1) * p), 0, sorted.length - 1)]!;
}

function isUniformCard(
  intensities: Float64Array,
  width: Pixels,
  height: Pixels,
  pLo: number,
  pHi: number,
): boolean {
  if (!(pHi > 0)) return false;
  if (pHi - pLo <= 0.02 * pHi) return true;
  if (pLo <= 0 || pHi > 2.2 * pLo) return false;
  const x0 = Math.floor(width * 0.25);
  const x1 = Math.max(x0 + 1, Math.ceil(width * 0.75));
  const y0 = Math.floor(height * 0.25);
  const y1 = Math.max(y0 + 1, Math.ceil(height * 0.75));
  let cMin = Infinity;
  let cMax = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const v = intensities[y * width + x]!;
      if (v < cMin) cMin = v;
      if (v > cMax) cMax = v;
    }
  }
  return cMax > 0 && cMax - cMin <= 0.12 * cMax;
}

export interface PlaneStretchBounds {
  readonly blackFloor: number;
  readonly whiteSpan: number;
  readonly flatCard: boolean;
  readonly cardCdM2: number;
}

export function computePlaneStretchBounds(
  planeRgba: Float32Array,
  width: Pixels,
  height: Pixels,
  stride: number,
  tone: ToneRecipeRecord,
): PlaneStretchBounds {
  const pixelCount = width * height;
  const values = new Float64Array(pixelCount);
  const lumas = new Float64Array(pixelCount);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * stride + x) * 4;
      const r = Math.max(0, planeRgba[o]!);
      const g = Math.max(0, planeRgba[o + 1]!);
      const b = Math.max(0, planeRgba[o + 2]!);
      const idx = y * width + x;
      lumas[idx] = REC709_LUMA[0]! * r + REC709_LUMA[1]! * g + REC709_LUMA[2]! * b;
      if (tone.kind === 'press') {
        values[idx] = (r * tone.balance[0] + g * tone.balance[1] + b * tone.balance[2]) / 3;
      } else if (tone.kind === 'xray') {
        values[idx] = Math.max(r, g, b);
      } else if (tone.kind === 'survey') {
        values[idx] = (r + g + b) / 3;
      } else {
        values[idx] = lumas[idx]!;
      }
    }
  }

  const x0 = Math.floor(width * 0.25);
  const x1 = Math.max(x0 + 1, Math.ceil(width * 0.75));
  const y0 = Math.floor(height * 0.25);
  const y1 = Math.max(y0 + 1, Math.ceil(height * 0.75));
  let centerSum = 0;
  let centerCount = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      centerSum += lumas[y * width + x]!;
      centerCount++;
    }
  }
  const cardCdM2 = Math.max(1e-30, centerSum / Math.max(1, centerCount));

  if (tone.kind === 'survey') {
    const pLo = percentile(values, tone.blackPercentile);
    const pHi = percentile(values, tone.whitePercentile);
    const flatCard = isUniformCard(values, width, height, pLo, pHi);
    const white = Math.max(pLo + 1e-12, pHi);
    return { blackFloor: flatCard ? 0 : pLo, whiteSpan: flatCard ? cardCdM2 : white - pLo, flatCard, cardCdM2 };
  }
  if (tone.kind === 'press') {
    const pLo = percentile(values, 0.02);
    const pHi = percentile(values, 0.995);
    const flatCard = isUniformCard(values, width, height, pLo, pHi);
    const white = Math.max(pLo + 1e-12, pHi);
    return { blackFloor: flatCard ? 0 : pLo, whiteSpan: flatCard ? cardCdM2 : white - pLo, flatCard, cardCdM2 };
  }
  if (tone.kind === 'xray') {
    const white = Math.max(1e-15, percentile(values, 0.995));
    return { blackFloor: 0, whiteSpan: white, flatCard: false, cardCdM2 };
  }
  if (tone.kind === 'look') {
    const p02 = percentile(lumas, 0.02);
    const p50 = percentile(lumas, 0.5);
    const p98 = percentile(lumas, 0.98);
    const flatCard = isUniformCard(lumas, width, height, p02, p98);
    const blackFloor = flatCard ? 0 : p02 * tone.black;
    const refGrey = Math.max(1e-12, flatCard ? p50 : p50 - blackFloor || p98 * 0.25);
    return { blackFloor, whiteSpan: refGrey, flatCard, cardCdM2 };
  }
  return { blackFloor: 0, whiteSpan: cardCdM2, flatCard: false, cardCdM2 };
}

export function summarizeCameraCapture(
  input: LinearLightPicture,
  instrument: InstrumentRecord,
  stages: CameraStageSwitches = {},
): Result<CaptureSummary, CaptureFault> {
  const validPicture = validateLightPicture(input);
  if (!validPicture.ok) return validPicture;
  const validInstrument = validateInstrumentRecord(instrument);
  if (!validInstrument.ok) return validInstrument;

  const pic = validPicture.value;
  const metered = meterInstrumentExposure(pic.radianceWm2Sr, pic.width, pic.height, pic.bands, instrument);
  const fNumber = clamp(
    instrument.focus.fNumber ?? metered.fNumber,
    instrument.lens.fNumberRange[0],
    instrument.lens.fNumberRange[1],
  );
  const dof = depthOfFieldRangeM(instrument.focus.focusDistanceM, instrument.lens.focalLengthMm, fNumber);
  const breathingScale = instrument.focus.enableBreathing === false
    ? 1
    : focusBreathingScale(instrument.focus.focusDistanceM, instrument.lens.focalLengthMm, instrument.lens.breathing);
  const ghostCount = stages.lensAndStars === false
    ? 0
    : traceLensGhosts(instrument.lens, fNumber, pic.bands).length;

  let sensor: SensorBudgetStats | undefined;
  let film: FilmTelemetryStats | undefined;

  if (instrument.medium.kind === 'digital') {
    const detector = instrument.medium;
    const areaM2 = effectiveCollectingAreaM2(instrument.lens, fNumber, instrument.pupil);
    const viewportSr = pic.pixelScaleArcsec * pic.pixelScaleArcsec * STERADIANS_PER_ARCSEC2;
    const photositeArcsec = (detector.pixelSizeUm * 1e-3 / Math.max(instrument.lens.focalLengthMm, 1e-3)) * ARCSEC_PER_RADIAN;
    const photositeSr = photositeArcsec * photositeArcsec * STERADIANS_PER_ARCSEC2;
    const effectivePixelSr = Math.min(viewportSr, photositeSr);
    const darkPerFrameE = detectorDarkCurrentEPerS(detector, pic.atmosphere?.ambientC ?? 10) * metered.exposureS;
    const conv = pic.bands.map((band, index) => {
      const qe = clamp(detector.qeByBand[index % detector.qeByBand.length] ?? 0.7, 0.001, 1);
      return photonsPerM2SrS(1, band.wavelengthUm) * areaM2 * instrument.lens.transmission * qe * effectivePixelSr * metered.exposureS;
    });
    const bandCount = pic.bands.length;
    const pixelCount = pic.width * pic.height;
    let sumE = 0;
    let peakE = 0;
    for (let i = 0; i < pixelCount; i++) {
      for (let b = 0; b < bandCount; b++) {
        const e = Math.max(0, pic.radianceWm2Sr[i * bandCount + b]!) * conv[b]! * metered.stackCount;
        sumE += e;
        if (e > peakE) peakE = e;
      }
    }
    sensor = {
      collectingAreaM2: areaM2,
      meanSignalE: sumE / Math.max(1, pixelCount * bandCount),
      peakSignalE: peakE,
      darkEPerPixel: darkPerFrameE * metered.stackCount,
      readNoiseE: detector.readNoiseElectrons,
      fullWellE: detector.fullWellElectrons,
      gapCount: detector.chipGaps.length,
    };
  } else if (instrument.medium.kind === 'film') {
    film = {
      stockId: instrument.medium.stockId,
      effectiveSeconds: metered.exposureS,
      halationRadiusUm: 0,
      halationStrength: 0,
      veilMeanOd: 0,
      dyeFraction: [1, 1, 1],
      meteredFNumber: fNumber,
      meteredSeconds: metered.exposureS,
      meteredStatus: 0,
    };
  }

  let scotopicShare = 0;
  let whiteLevel = (12.5 * fNumber * fNumber) / Math.max(1e-9, metered.iso * metered.exposureS);
  if (instrument.tone.kind === 'eye-vision') {
    const logL = Math.log10(Math.max(1e-7, metered.sceneLuminanceCdM2));
    const logLo = Math.log10(Math.max(1e-7, instrument.tone.mesopicLowCdM2));
    const logHi = Math.log10(Math.max(instrument.tone.mesopicLowCdM2 * 2, instrument.tone.mesopicHighCdM2));
    scotopicShare = 1 - clamp((logL - logLo) / Math.max(0.2, logHi - logLo), 0, 1);
    whiteLevel = Math.max(1e-7, metered.sceneLuminanceCdM2) / (MIDDLE_GREY_LINEAR * (1 - 0.72 * scotopicShare));
  } else if (instrument.tone.kind === 'radio') {
    whiteLevel = instrument.tone.maxBrightnessK;
  } else if (instrument.tone.kind === 'natural' || instrument.tone.kind === 'look') {
    whiteLevel *= Math.pow(2, Math.max(1.5, instrument.tone.shoulder));
  }

  return succeeded({
    width: pic.width,
    height: pic.height,
    instrumentId: instrument.id,
    instrumentName: instrument.name,
    metered,
    stats: {
      focus: {
        focusDistanceM: instrument.focus.focusDistanceM,
        fNumber,
        hyperfocalDistanceM: dof.hyperfocalM,
        nearSharpM: dof.nearM,
        farSharpM: dof.farM,
        breathingScale,
      },
      flare: { ghostCount },
      sensor,
      film,
      tone: { whiteLevel, scotopicShare },
    },
  });
}

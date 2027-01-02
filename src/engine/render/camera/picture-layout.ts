import { observer } from '../../../core/physics/light/cie';
import { perUm, planckUm, radiationUmK } from '../../../core/physics/light/planck';
import { filmCurveWords } from '../picture/camera';
import { filmFrameFromInstrument, projectRadianceToFilmLayers } from '../film/record';
import { clampRange as clamp, DEFAULT_VISIBLE_BANDS, PHOTOPIC_LM_PER_W, type LightBand } from './capture/input';
import { focusBreathingScale, sensorPitchMm } from './capture/focus';
import { surfaceCoatingReflectance, traceLensGhosts } from './capture/flare';
import { detectorDarkCurrentEPerS, effectiveCollectingAreaM2 } from './capture/meter';
import type { CameraStageSwitches, InstrumentRecord } from './capture/records';
import { photonsPerM2SrS, ARCSEC_PER_RADIAN, STERADIANS_PER_ARCSEC2 } from './capture/input';
import type { EyeColourSense } from './lens/eye/senses.gpu';
import { packBrightSourcesBuffer } from './lens/gpu-pack';
import { REC709_LUMA } from '../../../core/physics/light/srgb.twin';
import { PHYSICAL_CAMERA_PRESETS } from '../../run/config/physical-cameras.gen';

// source: CIE 1951 scotopic luminous efficacy peak 1700 lm/W at 507 nm
const SCOTOPIC_LM_PER_W = 1700;

export const BRIDGE_PARAMS_BYTES = 160;
export const FOCUS_MOTION_PARAMS_BYTES = 112;
export const GLARE_PARAMS_BYTES = 144;
export const SENSOR_PARAMS_BYTES = 96;

export const TONE_MODE = {
  filmPass: 0,
  natural: 1,
  survey: 3,
  press: 4,
  radio: 5,
  xray: 6,
} as const;

export const OPTICS_FLAG = {
  focus: 1,
  motion: 2,
} as const;

export const GLARE_FLAG = {
  starburst: 1,
  ghosts: 2,
  corona: 4,
  lashes: 8,
  pointBokeh: 16,
} as const;

export const SENSOR_FLAG = {
  freezeNoise: 1,
  linear: 2,
} as const;

export interface GpuBrightSource {
  readonly xPx: number;
  readonly yPx: number;
  readonly depthM: number;
  readonly fluxRgb: readonly [number, number, number];
  readonly radiusPx?: number;
}

export type Projection3 = readonly [number, number, number, number, number, number, number, number, number];

function scotopicWeight(nm: number): number {
  const sigma = nm < 507 ? 42 : 46;
  return Math.exp(-0.5 * ((nm - 507) / sigma) ** 2);
}

export function spectralProjectionRows(
  instrument: InstrumentRecord,
  bands: readonly LightBand[] = DEFAULT_VISIBLE_BANDS,
): Projection3 {
  if (instrument.medium.kind === 'film') {
    const unitR = new Float32Array([1, 0, 0]);
    const unitG = new Float32Array([0, 1, 0]);
    const unitB = new Float32Array([0, 0, 1]);
    const colR = projectRadianceToFilmLayers(unitR, 1, 1, bands, instrument.medium.stockId).rgba;
    const colG = projectRadianceToFilmLayers(unitG, 1, 1, bands, instrument.medium.stockId).rgba;
    const colB = projectRadianceToFilmLayers(unitB, 1, 1, bands, instrument.medium.stockId).rgba;
    return [
      colR[0]!, colG[0]!, colB[0]!,
      colR[1]!, colG[1]!, colB[1]!,
      colR[2]!, colG[2]!, colB[2]!,
    ];
  }
  if (instrument.tone.kind === 'radio' || instrument.tone.kind === 'xray') {
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  }
  const kelvin = instrument.tone.kind === 'natural' || instrument.tone.kind === 'look'
    ? instrument.tone.whiteKelvin
    : instrument.tone.kind === 'eye-vision'
      ? instrument.tone.photopicWhiteKelvin
      : 5772;
  const vWeights = bands.map(band => Math.max(0.05, observer(band.wavelengthUm * 1000)[1]) * PHOTOPIC_LM_PER_W);
  const perBand = bands.map(band => Math.max(1e-30, planckUm(band.wavelengthUm, kelvin) * band.wavelengthUm * band.fractionalBandwidth));
  let cd = 0;
  for (let b = 0; b < bands.length; b++) cd += perBand[b]! * vWeights[b]!;
  const g0 = cd / perBand[0]!;
  const g1 = cd / perBand[Math.min(1, bands.length - 1)]!;
  const g2 = cd / perBand[Math.min(2, bands.length - 1)]!;
  return [g0, 0, 0, 0, g1, 0, 0, 0, g2];
}

export function eyeColourSense(instrument: InstrumentRecord, bands: readonly LightBand[] = DEFAULT_VISIBLE_BANDS): EyeColourSense & { readonly rodShare: number } {
  const { tone } = instrument, rows = spectralProjectionRows(instrument, bands);
  const [tintRgb, least, kelvin] = tone.kind === 'eye-vision' ? [tone.scotopicTint, tone.contrastFloor, tone.photopicWhiteKelvin] as const : [[1, 1, 1] as const, 0, 5772] as const;
  const sees = [0, 1, 2].map(channel => {
    const { wavelengthUm, fractionalBandwidth } = bands[Math.min(channel, bands.length - 1)]!;
    return { gain: rows[channel * 4]!, rods: scotopicWeight(wavelengthUm * 1000) * SCOTOPIC_LM_PER_W, white: planckUm(wavelengthUm, kelvin) * wavelengthUm * fractionalBandwidth };
  });
  const rod = (channel: number) => sees[channel]!.rods / Math.max(1e-30, sees[channel]!.gain);
  const white = sees.map(({ gain, white: light }) => gain * light), sum = REC709_LUMA.reduce((total, share, channel) => total + share * white[channel]!, 0);
  // source: ESTIMATE: how light a night seen by rods alone is drawn on a lit screen
  return { rodsRgb: [rod(0), rod(1), rod(2)], tintRgb, nightShare: 0.55, least, rodShare: white.reduce((total, light, channel) => total + rod(channel) * light, 0) / sum };
}

export function toneModeForInstrument(instrument: InstrumentRecord, alreadySrgb: boolean, flatCard = false): number {
  if (alreadySrgb || instrument.tone.kind === 'film-pass' || instrument.tone.kind === 'eye-vision') return TONE_MODE.filmPass;
  if (flatCard && (instrument.tone.kind === 'survey' || instrument.tone.kind === 'press')) return TONE_MODE.natural;
  if (instrument.tone.kind === 'survey') return TONE_MODE.survey;
  if (instrument.tone.kind === 'press') return TONE_MODE.press;
  if (instrument.tone.kind === 'radio') return TONE_MODE.radio;
  if (instrument.tone.kind === 'xray') return TONE_MODE.xray;
  return TONE_MODE.natural;
}

// source: ISO 12232, the speed of a sensor by saturation: it is full at 78 / S lux seconds. H = pi / 4 L T t / N^2
export function fullAtCdM2({ medium, tone, lens }: InstrumentRecord, { fNumber, exposureS, iso }: { readonly fNumber: number; readonly exposureS: number; readonly iso: number }): number | undefined {
  if (medium.kind !== 'digital' || medium.architecture !== 'cmos_abg' || tone.kind !== 'natural') return undefined;
  return 78 / iso * 4 * fNumber ** 2 / (Math.PI * lens.transmission * exposureS);
}

export interface BridgePackOptions {
  readonly width: number;
  readonly height: number;
  readonly stride: number;
  readonly alreadySrgb: boolean;
  readonly refGreyCdM2: number;
  readonly blackFloor?: number;
  readonly whiteSpan?: number;
  readonly flatCard?: boolean;
  readonly bands?: readonly LightBand[];
  readonly projection?: Projection3;
}

export function packBridgeParams(
  instrument: InstrumentRecord,
  stages: CameraStageSwitches,
  opts: BridgePackOptions,
): ArrayBuffer {
  const buf = new ArrayBuffer(BRIDGE_PARAMS_BYTES);
  const u32 = new Uint32Array(buf, 0, 4);
  const f32 = new Float32Array(buf, 16, 36);
  const bands = opts.bands ?? DEFAULT_VISIBLE_BANDS;
  const flatCard = opts.flatCard ?? false;
  const mode = toneModeForInstrument(instrument, opts.alreadySrgb, flatCard);
  u32.set([opts.width, opts.height, opts.stride, mode]);

  const mat = opts.projection ?? spectralProjectionRows(instrument, bands);
  const tone = instrument.tone;
  const key = flatCard && (tone.kind === 'survey' || tone.kind === 'press')
    ? 0.18
    : tone.kind === 'natural'
      ? tone.keyLuminance
      : tone.kind === 'look'
        ? tone.key
        : 0.18;
  const contrast = flatCard && (tone.kind === 'survey' || tone.kind === 'press')
    ? 1.0
    : tone.kind === 'natural' || tone.kind === 'look'
      ? tone.contrast
      : 1.0;
  const shoulder = flatCard && (tone.kind === 'survey' || tone.kind === 'press')
    ? 6.0
    : tone.kind === 'natural' || tone.kind === 'look' || tone.kind === 'press'
      ? tone.shoulder
      : 3.5;
  const saturation = flatCard && (tone.kind === 'survey' || tone.kind === 'press')
    ? 1.0
    : tone.kind === 'natural' || tone.kind === 'survey' || tone.kind === 'press'
      ? tone.saturation
      : tone.kind === 'look'
        ? Math.min(2.5, tone.chroma * 0.6)
        : 1.0;

  const flash = stages.flash !== false && instrument.flash?.enabled ? instrument.flash : undefined;
  const flashCoeff = flash
    ? (0.125 * flash.guideNumberM * flash.guideNumberM * flash.power) / Math.max(instrument.exposure.exposureS, 1e-6)
    : 0;
  const flashTint = flash ? flashColourScale(bands, flash.kelvin) : [1, 1, 1] as const;

  const extra = tone.kind === 'survey'
    ? Math.max(0.1, tone.luptonQ) * tone.stretch
    : tone.kind === 'press'
      ? tone.longCompression
      : tone.kind === 'xray'
        ? tone.asinhStretch
        : 0;

  let whiteSpan = Math.max(opts.whiteSpan ?? opts.refGreyCdM2, 1e-12);
  let blackFloor = opts.blackFloor ?? 0;

  let eyeVec: [number, number, number, number] = [0, 0, 0, 0];
  let eyeTintVec: [number, number, number, number] = [1, 1, 1, 0];
  let eyeScotopicVec: [number, number, number, number] = [0, 0, 0, 0];

  if (tone.kind === 'radio') {
    const um = bands[0]?.wavelengthUm ?? 2.14e5;
    const bwUm = um * (bands[0]?.fractionalBandwidth ?? 0.15);
    const lo = tone.logScale ? Math.log10(Math.max(1e-6, tone.minBrightnessK)) : tone.minBrightnessK;
    const hi = tone.logScale ? Math.log10(Math.max(tone.minBrightnessK * 1.1, tone.maxBrightnessK)) : tone.maxBrightnessK;
    blackFloor = lo;
    whiteSpan = Math.max(1e-9, hi - lo);
    eyeVec = [radiationUmK / um, perUm / Math.pow(um, 5), bwUm, tone.logScale ? 1 : 0];
  } else if (tone.kind === 'xray') {
    eyeVec = [tone.softWeight[0], tone.softWeight[1], tone.softWeight[2], 0];
    eyeTintVec = [tone.mediumWeight[0], tone.mediumWeight[1], tone.mediumWeight[2], 0];
    eyeScotopicVec = [tone.hardWeight[0], tone.hardWeight[1], tone.hardWeight[2], 0];
  } else if (tone.kind === 'press' && !flatCard) {
    eyeTintVec = [tone.balance[0], tone.balance[1], tone.balance[2], 0];
  }

  // source: picture/camera.ts, the curve is white where the sensor is full, and can bend only a stop beyond where its straight part would be
  const full = stages.medium === false ? undefined : fullAtCdM2(instrument, instrument.exposure);
  const { knee, whiteScale } = filmCurveWords({ grey: key, contrast, toe: 0, latitude: Math.max(1 + Math.log2(1 / key) / contrast, full ? Math.log2(full / whiteSpan) : shoulder) });
  f32.set([
    mat[0], mat[1], mat[2], knee,
    mat[3], mat[4], mat[5], whiteScale,
    mat[6], mat[7], mat[8], 0,
    key, contrast, shoulder, saturation,
    flashCoeff, flashTint[0], flashTint[1], flashTint[2],
    stages.lensAndStars === false ? 0 : instrument.lens.vignettingStops,
    whiteSpan,
    blackFloor,
    extra,
    eyeVec[0], eyeVec[1], eyeVec[2], eyeVec[3],
    eyeTintVec[0], eyeTintVec[1], eyeTintVec[2], eyeTintVec[3],
    eyeScotopicVec[0], eyeScotopicVec[1], eyeScotopicVec[2], eyeScotopicVec[3],
  ]);
  return buf;
}

function flashColourScale(bands: readonly LightBand[], kelvin: number): readonly [number, number, number] {
  const ref = bands.map(b => Math.max(1e-30, planckUm(b.wavelengthUm, 5500) * b.wavelengthUm * b.fractionalBandwidth));
  const fl = bands.map(b => Math.max(1e-30, planckUm(b.wavelengthUm, kelvin) * b.wavelengthUm * b.fractionalBandwidth));
  const ratios = bands.map((_, i) => fl[i]! / ref[i]!);
  const mid = ratios[1] ?? ratios[0] ?? 1;
  return [
    (ratios[0] ?? 1) / mid,
    (ratios[1] ?? 1) / mid,
    (ratios[2] ?? 1) / mid,
  ];
}

export interface CameraPassPlaneOptions {
  readonly width: number;
  readonly height: number;
  readonly stride: number;
  readonly pixelScaleArcsec: number;
  readonly fNumber: number;
}

export interface FocusMotionPackOptions extends CameraPassPlaneOptions {
  readonly exposureS: number;
  readonly globalDxPx?: number;
  readonly globalDyPx?: number;
}

export function packFocusMotionParams(
  instrument: InstrumentRecord,
  stages: CameraStageSwitches,
  opts: FocusMotionPackOptions,
): { readonly buffer: ArrayBuffer; readonly active: boolean } {
  const buf = new ArrayBuffer(FOCUS_MOTION_PARAMS_BYTES);
  const u32 = new Uint32Array(buf, 0, 4);
  const f32 = new Float32Array(buf, 16, 24);
  const lens = instrument.lens;
  const focus = instrument.focus;
  const fNumber = clamp(focus.fNumber ?? opts.fNumber, lens.fNumberRange[0], lens.fNumberRange[1]);
  const focusActive = stages.focus !== false && Number.isFinite(focus.focusDistanceM);
  const motionActive = stages.movement !== false && (
    Math.hypot(opts.globalDxPx ?? 0, opts.globalDyPx ?? 0) >= 0.25 || instrument.mount.kind === 'fixed'
  );
  const flags = (focusActive ? OPTICS_FLAG.focus : 0) | (motionActive ? OPTICS_FLAG.motion : 0);
  u32.set([opts.width, opts.height, opts.stride, flags]);

  const pitchMm = sensorPitchMm(lens.focalLengthMm, opts.pixelScaleArcsec);
  const breathing = focus.enableBreathing === false
    ? 1
    : focusBreathingScale(focus.focusDistanceM, lens.focalLengthMm, lens.breathing);
  const blades = lens.blades;
  const cat = lens.catEye;
  f32.set([
    Number.isFinite(focus.focusDistanceM) ? focus.focusDistanceM : 1e30,
    lens.focalLengthMm,
    fNumber,
    Math.max(pitchMm, 1e-9),
    lens.fNumberRange[0],
    blades ? Math.floor(blades.count) : 0,
    blades ? (blades.turnDeg * Math.PI) / 180 : 0,
    blades ? clamp(blades.curvature, 0, 1) : 0,
    lens.swirl,
    instrument.pupil?.centralObstructionRatio ?? 0,
    focus.maxBokehRadiusPx ?? 16,
    breathing,
    cat?.frontOffsetRatio ?? 0,
    cat?.frontRadiusRatio ?? 0,
    cat?.rearOffsetRatio ?? 0,
    cat?.rearRadiusRatio ?? 0,
    opts.exposureS,
    opts.globalDxPx ?? 0,
    opts.globalDyPx ?? 0,
    opts.pixelScaleArcsec,
    0, 0, 0, 0,
  ]);
  return { buffer: buf, active: focusActive || motionActive };
}

export interface GlarePackOptions extends CameraPassPlaneOptions {
  readonly meanRgb: readonly [number, number, number];
  readonly sources: readonly GpuBrightSource[];
  readonly bands?: readonly LightBand[];
  readonly seed?: number;
}

export function packGlareParams(
  instrument: InstrumentRecord,
  stages: CameraStageSwitches,
  opts: GlarePackOptions,
): {
  readonly paramsBuffer: ArrayBuffer;
  readonly ghostsBuffer: Float32Array;
  readonly sourcesBuffer: Float32Array;
  readonly active: boolean;
} {
  const bands = opts.bands ?? DEFAULT_VISIBLE_BANDS;
  const lens = instrument.lens;
  const fNumber = clamp(instrument.focus.fNumber ?? opts.fNumber, lens.fNumberRange[0], lens.fNumberRange[1]);
  const wideOpen = lens.fNumberRange[0];
  const blades = lens.blades;

  const stopRatio = blades && blades.count >= 3 && fNumber > wideOpen * 1.02
    ? clamp((fNumber / wideOpen - 1) / 3.0, 0, 1)
    : 0;
  const straightness = blades ? 1 - clamp(blades.curvature, 0, 1) * 0.85 : 0;
  const starburstStrength = stages.lensAndStars !== false ? stopRatio * straightness : 0;
  const minSide = Math.min(opts.width, opts.height);
  const starburstReachPx = Math.min(
    Math.max(opts.width, opts.height) * 0.42,
    Math.max(10 + 22 * stopRatio, minSide * (0.08 + 0.16 * stopRatio)),
  );

  const ghosts = stages.lensAndStars !== false ? traceLensGhosts(lens, fNumber, bands, 10) : [];
  const dirt = clamp(lens.condition.dirt, 0, 1);
  const veilByBand = bands.map((band, bi) => {
    let sum = 0;
    if (stages.lensAndStars !== false && lens.surfaces.length >= 2) {
      const nm = band.wavelengthUm * 1000;
      const refl = lens.surfaces.map((s, k) => {
        const nBefore = k === 0 ? 1.0 : lens.surfaces[k - 1]!.glassIndex;
        return surfaceCoatingReflectance(s.coating, Math.max(nBefore, s.glassIndex), nm, s.referenceNm);
      });
      for (let i = 1; i < refl.length; i++) for (let j = 0; j < i; j++) sum += refl[i]! * refl[j]!;
    }
    const coeff = clamp(sum * 0.25, 0, 0.04) + dirt * 0.035;
    return opts.meanRgb[Math.min(bi, 2)]! * coeff;
  });

  const eye = instrument.medium.kind === 'eye' && stages.lensAndStars !== false ? instrument.medium : undefined;
  const eyeCam = PHYSICAL_CAMERA_PRESETS.human_eye;
  const coronaCorePx = eye ? eyeCam.aureoleCorePx : 0;
  const coronaBeta = eye ? (eyeCam.aureoleBeta ?? 2.45) : 2.45;
  const coronaAmp = eye && eye.coronaStrength > 0 && coronaCorePx > 0
    ? (eyeCam.aureoleEnergyFrac * eye.coronaStrength * (coronaBeta - 1)) / (Math.PI * coronaCorePx * coronaCorePx)
    : 0;
  const lashFactor = eye && eye.lashStrength > 0 && eye.squint > 0
    ? eye.lashStrength * (0.2 + 0.8 * eye.squint)
    : 0;

  const pointBokeh = stages.focus !== false && Number.isFinite(instrument.focus.focusDistanceM) && opts.sources.length > 0;
  const flags =
    (starburstStrength > 1e-4 && opts.sources.length > 0 ? GLARE_FLAG.starburst : 0) |
    (ghosts.length > 0 && opts.sources.length > 0 ? GLARE_FLAG.ghosts : 0) |
    (coronaAmp > 0 && opts.sources.length > 0 ? GLARE_FLAG.corona : 0) |
    (lashFactor > 0 && opts.sources.length > 0 ? GLARE_FLAG.lashes : 0) |
    (pointBokeh ? GLARE_FLAG.pointBokeh : 0);

  const buf = new ArrayBuffer(GLARE_PARAMS_BYTES);
  const u32 = new Uint32Array(buf, 0, 4);
  const f32 = new Float32Array(buf, 16, 32);
  const pitchMm = sensorPitchMm(lens.focalLengthMm, opts.pixelScaleArcsec);
  const cat = lens.catEye;

  u32.set([opts.width, opts.height, opts.stride, flags]);
  f32.set([
    Number.isFinite(instrument.focus.focusDistanceM) ? instrument.focus.focusDistanceM : 1e30,
    lens.focalLengthMm,
    fNumber,
    Math.max(pitchMm, 1e-9),
    wideOpen,
    blades ? Math.floor(blades.count) : 0,
    blades ? (blades.turnDeg * Math.PI) / 180 : 0,
    blades ? clamp(blades.curvature, 0, 1) : 0,
    lens.swirl,
    instrument.pupil?.centralObstructionRatio ?? 0,
    instrument.focus.maxBokehRadiusPx ?? 16,
    starburstStrength,
    cat?.frontOffsetRatio ?? 0,
    cat?.frontRadiusRatio ?? 0,
    cat?.rearOffsetRatio ?? 0,
    cat?.rearRadiusRatio ?? 0,
    starburstReachPx,
    veilByBand[0] ?? 0,
    veilByBand[1] ?? 0,
    veilByBand[2] ?? 0,
    coronaAmp,
    coronaCorePx,
    coronaBeta,
    lashFactor,
    bands[0]?.wavelengthUm ?? 0.64,
    bands[1]?.wavelengthUm ?? 0.55,
    bands[2]?.wavelengthUm ?? 0.45,
    eye ? (eye.lashTiltDeg * Math.PI) / 180 : 0,
    ghosts.length,
    opts.sources.length,
    (opts.seed ?? 1) >>> 0,
    0,
  ]);

  const ghostsBuffer = new Float32Array(Math.max(1, ghosts.length) * 8);
  ghosts.forEach((g, idx) => {
    const o = idx * 8;
    ghostsBuffer[o] = g.positionScale;
    ghostsBuffer[o + 1] = g.radiusFrac;
    ghostsBuffer[o + 4] = g.weightByBand[0] ?? 0;
    ghostsBuffer[o + 5] = g.weightByBand[1] ?? 0;
    ghostsBuffer[o + 6] = g.weightByBand[2] ?? 0;
  });

  const sourcesBuffer = packBrightSourcesBuffer(opts.sources);

  const hasVeil = veilByBand.some(v => v > 0);
  return { paramsBuffer: buf, ghostsBuffer, sourcesBuffer, active: flags !== 0 || hasVeil };
}

export interface SensorPackOptions extends CameraPassPlaneOptions {
  readonly exposureS: number;
  readonly stackCount: number;
  readonly seed: number;
  readonly bands?: readonly LightBand[];
  readonly ambientC?: number;
}

export function packSensorParams(
  instrument: InstrumentRecord,
  stages: CameraStageSwitches,
  opts: SensorPackOptions,
): { readonly buffer: ArrayBuffer; readonly active: boolean } {
  const buf = new ArrayBuffer(SENSOR_PARAMS_BYTES);
  if (instrument.medium.kind !== 'digital' || stages.medium === false) {
    return { buffer: buf, active: false };
  }
  const detector = instrument.medium;
  const lens = instrument.lens;
  const bands = opts.bands ?? DEFAULT_VISIBLE_BANDS;
  const proj = spectralProjectionRows(instrument, bands);
  const areaM2 = effectiveCollectingAreaM2(lens, opts.fNumber, instrument.pupil);
  const viewportSr = opts.pixelScaleArcsec * opts.pixelScaleArcsec * STERADIANS_PER_ARCSEC2;
  const photositeArcsec = (detector.pixelSizeUm * 1e-3 / Math.max(lens.focalLengthMm, 1e-3)) * ARCSEC_PER_RADIAN;
  const photositeSr = photositeArcsec * photositeArcsec * STERADIANS_PER_ARCSEC2;
  const photositesPerPixel = Math.max(1, viewportSr / Math.max(photositeSr, 1e-30));

  const frames = Math.max(1, Math.round(opts.stackCount));
  const noiseSampleCount = frames * photositesPerPixel;
  const darkPerFrameE = detectorDarkCurrentEPerS(detector, opts.ambientC ?? 10) * opts.exposureS;
  const isLinear = detector.architecture === 'ideal' || detector.architecture === 'mcp' || detector.architecture === 'bolometer';
  const adcMaxE = (Math.pow(2, detector.bits) - 1 - detector.offsetAdu) * detector.gainEPerAdu;
  const fullWellE = isLinear ? 1e30 : Math.max(100, Math.min(detector.fullWellElectrons, adcMaxE));
  const readSigmaE = Math.sqrt(detector.readNoiseElectrons ** 2 + (isLinear ? 0 : (detector.gainEPerAdu ** 2) / 12));
  const effectiveStepE = isLinear ? 0 : detector.gainEPerAdu / noiseSampleCount;
  const freeze = Boolean(instrument.exposure.freezeNoise);

  const conv = bands.map((band, index) => {
    const qe = clamp(detector.qeByBand[index % detector.qeByBand.length] ?? 0.7, 0.001, 1);
    const perRad = photonsPerM2SrS(1, band.wavelengthUm) * areaM2 * lens.transmission * qe * photositeSr * opts.exposureS;
    const gain = Math.max(1e-30, proj[index * 4]!);
    return perRad / gain;
  });

  const u32 = new Uint32Array(buf, 0, 4);
  const f32 = new Float32Array(buf, 16, 12);
  const seedU32 = new Uint32Array(buf, 64, 4);
  const gapsU32 = new Uint32Array(buf, 80, 4);
  const bleedStrength = !isLinear && detector.enableBleed ? clamp(detector.bleedStrength, 0, 2) : 0;
  const pixelAreaCm2 = (detector.pixelSizeUm * 1e-4) ** 2;
  const cosmicProb = !freeze && detector.cosmicRatePerCm2S > 0
    ? clamp((detector.cosmicRatePerCm2S * pixelAreaCm2 * opts.exposureS * frames) / Math.max(1, bands.length), 0, 0.25)
    : 0;
  let hLo = 0, hHi = 0, vLo = 0, vHi = 0;
  for (const gap of detector.chipGaps) {
    const span = gap.orientation === 'horizontal' ? opts.height : opts.width;
    const centre = Math.floor(gap.positionFrac * span);
    const halfW = Math.max(0, Math.floor(gap.widthPx * 0.5));
    const lo = Math.max(0, centre - halfW);
    const hi = Math.min(span, centre + Math.max(0, gap.widthPx - 1 - halfW) + 1);
    if (gap.orientation === 'horizontal') { hLo = lo; hHi = hi; }
    else { vLo = lo; vHi = hi; }
  }
  u32.set([
    opts.width,
    opts.height,
    opts.stride,
    (freeze ? SENSOR_FLAG.freezeNoise : 0) | (isLinear ? SENSOR_FLAG.linear : 0),
  ]);
  f32.set([
    conv[0] ?? 1, conv[1] ?? 1, conv[2] ?? 1, darkPerFrameE,
    noiseSampleCount, readSigmaE, fullWellE, effectiveStepE,
    detector.offsetAdu, detector.prnu / Math.sqrt(photositesPerPixel), bleedStrength, cosmicProb,
  ]);
  seedU32.set([opts.seed >>> 0, frames >>> 0, 0, 0]);
  new Float32Array(buf, 72, 1)[0] = fullAtCdM2(instrument, { ...opts, iso: instrument.exposure.iso }) ?? 0;
  gapsU32.set([hLo >>> 0, hHi >>> 0, vLo >>> 0, vHi >>> 0]);
  return { buffer: buf, active: true };
}

export function filmFrameForGpuChain(instrument: InstrumentRecord, frameIndex: number, moment: bigint) {
  return filmFrameFromInstrument(instrument, {
    cdPerUnit: 1,
    skyCd: 0,
    frameIndex,
    seed: Number(moment & 0xffffffffn),
  });
}

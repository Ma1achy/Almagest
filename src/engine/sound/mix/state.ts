import { BANDS, EAR_RING_LEN, makeSplitter, type Splitter } from './bands.hot';
import type { EarBody, Hertz, OutputMode } from '../room/faces';
import { DEFAULT_PINNA, HUMAN_BODY, makeHeadScratch, updateListenerAxes, type HeadScratch } from './head.hot';
import { makeEarLimiter, type EarLimiter } from './limiter.hot';
import { STRIP_MAX, makeStrips, type Strips } from './strips/cache.hot';
import { makeTailFdn, type TailFdn } from './tail.hot';

export const MAX_VOICES = 64;
export const MAX_SOURCES = 64;
export const SOURCE_META_STRIDE = 2;
export const PATH_NUM_STRIDE = 14;
export const PATH_META_STRIDE = 3;

export const CROSSFADE_MAX = 512;
const BLOCK_MAX = 512;

export interface PackedScene {
  sourceMeta: Int32Array;
  sourcePower: Float64Array;
  pathCount: number;
  pathMeta: Int32Array;
  pathNumbers: Float64Array;
  soundMps: number;
  ears: Float64Array;
  tailSteps: number;
  tailStepS: number;
  tailSizeM: number;
  tailDirectionShare: number;
  tailHasDir: number;
  tailDirX: number;
  tailDirY: number;
  tailDirZ: number;
  tailEnergy: Float64Array;
}

export function makePackedScene(maxPaths = 256, maxTailSteps = 128): PackedScene {
  return {
    sourceMeta: new Int32Array(MAX_SOURCES * SOURCE_META_STRIDE),
    sourcePower: new Float64Array(MAX_SOURCES * BANDS),
    pathCount: 0,
    pathMeta: new Int32Array(maxPaths * PATH_META_STRIDE),
    pathNumbers: new Float64Array(maxPaths * PATH_NUM_STRIDE),
    soundMps: 0,
    ears: new Float64Array([
      0, 0, -1, 0, 1, 0,
      HUMAN_BODY.headRadiusM, HUMAN_BODY.earDistanceM, HUMAN_BODY.earBackRad ?? 0.12, HUMAN_BODY.shoulder ?? 1,
      DEFAULT_PINNA.scale, DEFAULT_PINNA.depth, DEFAULT_PINNA.fold,
    ]),
    tailSteps: 0,
    tailStepS: 0.05,
    tailSizeM: 0,
    tailDirectionShare: 0,
    tailHasDir: 0,
    tailDirX: 0,
    tailDirY: 0,
    tailDirZ: -1,
    tailEnergy: new Float64Array(maxTailSteps * BANDS),
  };
}

export interface SoundMixer {
  sampleRate: Hertz;
  output: OutputMode;

  secLo: number;
  secMid: number;
  secHi: number;
  fracS: number;
  pace: number;
  rateTrim: number;
  clockInitialised: number;

  hasMedium: number;
  soundMps: number;

  pinna: { scale: number; depth: number; fold: number };
  body: EarBody;

  strips: Strips;
  sourceMeta: Int32Array;

  voiceStrip: Float32Array;

  split: Splitter;
  bandTargetScratch: Float64Array;
  shoulderLpCoeff: number;

  slotActive: Uint8Array;
  slotDropping: Uint8Array;
  slotKey: Int32Array;
  slotSourceIdx: Int32Array;
  slotFeeds: Uint8Array;
  slotBiquadOn: Uint8Array;

  slotEnv: Float64Array;
  slotTargetEnv: Float64Array;

  slotBaseDelayS: Float64Array;
  slotShift: Float64Array;
  slotDistanceM: Float64Array;
  slotDir: Float64Array;
  slotRawBandPa: Float64Array;

  slotDelayL: Float64Array;
  slotTargetDelayL: Float64Array;
  slotDelayR: Float64Array;
  slotTargetDelayR: Float64Array;

  slotShDelayL: Float64Array;
  slotShDelayR: Float64Array;
  slotShGainL: Float64Array;
  slotShGainR: Float64Array;
  slotShLpStateL: Float64Array;
  slotShLpStateR: Float64Array;

  slotBandL: Float64Array;
  slotTargetBandL: Float64Array;
  slotBandR: Float64Array;
  slotTargetBandR: Float64Array;

  slotFilter: Float64Array;
  slotEarRingL: Float32Array;
  slotEarRingR: Float32Array;
  slotEarWritePos: Int32Array;

  slotBiquadCoeffsL: Float64Array;
  slotBiquadCoeffsR: Float64Array;
  slotBiquadStateL: Float64Array;
  slotBiquadStateR: Float64Array;

  candScore: Float64Array;
  candChosen: Uint8Array;
  maskFloor: Float64Array;
  dirVecScratch: [number, number, number];

  head: HeadScratch;
  tail: TailFdn;
  limiter: EarLimiter;

  masterGain: number;
  targetMasterGain: number;

  jumpRemaining: number;
  jumpTotal: number;
  jumpLeft: Float32Array;
  jumpRight: Float32Array;

  paLeft: Float32Array;
  paRight: Float32Array;
  lateFeed: Float32Array;
  activeVoiceCount: number;
  opsLastBlock: number;
}

export function makeMixer(sampleRate: Hertz = 48000, output: OutputMode = 'headphones'): SoundMixer {
  const sr = sampleRate;
  const pinna = { scale: DEFAULT_PINNA.scale, depth: DEFAULT_PINNA.depth, fold: DEFAULT_PINNA.fold };
  const body: EarBody = {
    headRadiusM: HUMAN_BODY.headRadiusM,
    earDistanceM: HUMAN_BODY.earDistanceM,
    earBackRad: HUMAN_BODY.earBackRad ?? 0.12,
    shoulder: HUMAN_BODY.shoulder ?? 1,
    pinna,
  };

  const mixer: SoundMixer = {
    sampleRate: sr,
    output,

    secLo: 0,
    secMid: 0,
    secHi: 0,
    fracS: 0,
    pace: 1,
    rateTrim: 1,
    clockInitialised: 0,

    hasMedium: 0,
    soundMps: 0,

    pinna,
    body,

    strips: makeStrips(MAX_SOURCES),
    sourceMeta: new Int32Array(MAX_SOURCES * SOURCE_META_STRIDE),

    voiceStrip: new Float32Array(STRIP_MAX),

    split: makeSplitter(sr),
    bandTargetScratch: new Float64Array(BANDS),
    shoulderLpCoeff: 1 - Math.exp((-2 * Math.PI * 1600) / sr),

    slotActive: new Uint8Array(MAX_VOICES),
    slotDropping: new Uint8Array(MAX_VOICES),
    slotKey: new Int32Array(MAX_VOICES),
    slotSourceIdx: new Int32Array(MAX_VOICES),
    slotFeeds: new Uint8Array(MAX_VOICES),
    slotBiquadOn: new Uint8Array(MAX_VOICES),

    slotEnv: new Float64Array(MAX_VOICES),
    slotTargetEnv: new Float64Array(MAX_VOICES),

    slotBaseDelayS: new Float64Array(MAX_VOICES),
    slotShift: new Float64Array(MAX_VOICES),
    slotDistanceM: new Float64Array(MAX_VOICES),
    slotDir: new Float64Array(MAX_VOICES * 3),
    slotRawBandPa: new Float64Array(MAX_VOICES * BANDS),

    slotDelayL: new Float64Array(MAX_VOICES),
    slotTargetDelayL: new Float64Array(MAX_VOICES),
    slotDelayR: new Float64Array(MAX_VOICES),
    slotTargetDelayR: new Float64Array(MAX_VOICES),

    slotShDelayL: new Float64Array(MAX_VOICES),
    slotShDelayR: new Float64Array(MAX_VOICES),
    slotShGainL: new Float64Array(MAX_VOICES),
    slotShGainR: new Float64Array(MAX_VOICES),
    slotShLpStateL: new Float64Array(MAX_VOICES),
    slotShLpStateR: new Float64Array(MAX_VOICES),

    slotBandL: new Float64Array(MAX_VOICES * BANDS),
    slotTargetBandL: new Float64Array(MAX_VOICES * BANDS),
    slotBandR: new Float64Array(MAX_VOICES * BANDS),
    slotTargetBandR: new Float64Array(MAX_VOICES * BANDS),

    slotFilter: new Float64Array(MAX_VOICES * 7),
    slotEarRingL: new Float32Array(MAX_VOICES * EAR_RING_LEN),
    slotEarRingR: new Float32Array(MAX_VOICES * EAR_RING_LEN),
    slotEarWritePos: new Int32Array(MAX_VOICES),

    slotBiquadCoeffsL: new Float64Array(MAX_VOICES * 10),
    slotBiquadCoeffsR: new Float64Array(MAX_VOICES * 10),
    slotBiquadStateL: new Float64Array(MAX_VOICES * 8),
    slotBiquadStateR: new Float64Array(MAX_VOICES * 8),

    candScore: new Float64Array(256),
    candChosen: new Uint8Array(256),
    maskFloor: new Float64Array(BANDS),
    dirVecScratch: [0, 0, -1],

    head: makeHeadScratch(),
    tail: makeTailFdn(sr),
    limiter: makeEarLimiter(sr),

    masterGain: 1,
    targetMasterGain: 1,

    jumpRemaining: 0,
    jumpTotal: 0,
    jumpLeft: new Float32Array(CROSSFADE_MAX),
    jumpRight: new Float32Array(CROSSFADE_MAX),

    paLeft: new Float32Array(BLOCK_MAX),
    paRight: new Float32Array(BLOCK_MAX),
    lateFeed: new Float32Array(BLOCK_MAX),
    activeVoiceCount: 0,
    opsLastBlock: 0,
  };
  updateListenerAxes([0, 0, -1], [0, 1, 0], 0, mixer.head.axes);
  return mixer;
}

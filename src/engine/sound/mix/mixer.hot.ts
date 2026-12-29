import { SAMPLE_RATE_HZ } from '../../../makers/shared/sound/time';
import { BANDS, makeSplitter, weightsInto, type Splitter } from './bands.hot';
import type { EarBody, Hertz, OutputMode } from '../room/faces';
import { DEFAULT_PINNA, evaluateHeadDirection, HUMAN_BODY, makeHeadScratch, updateListenerAxes, type HeadScratch } from './head.hot';
import { makeEarLimiter, processEarAndLimitBlock, resetEarLimiter, setEarExposure, type EarLimiter } from './limiter.hot';
import { CLOCK_WORD, makeStrips, readStrips, type Strips } from './strips.hot';
import { addTail, configureTailFromFlat, makeTailFdn, resetTailFdn, type TailFdn } from './tail.hot';

export const MAX_VOICES = 64;
export const MAX_SOURCES = 64;
export const SOURCE_META_STRIDE = 2;
export const PATH_NUM_STRIDE = 14;
export const PATH_META_STRIDE = 3;

const STRIP_MAX = 2048;
const EAR_RING_LEN = 256;
const EAR_RING_MASK = EAR_RING_LEN - 1;
const CROSSFADE_MAX = 512;
const BLOCK_MAX = 512;

// source: PRIOR: a way whose length leaps by more than 2 ms between two scenes is a new way, handed over, not a stretched old one.
const SAME_WAY_S = 0.002;
const HAND_OVER_S = 0.008;
const MASTER_S = 0.02;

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

export function resetMixer(mixer: SoundMixer): void {
  mixer.slotActive.fill(0);
  mixer.slotDropping.fill(0);
  mixer.slotEnv.fill(0);
  mixer.slotTargetEnv.fill(0);
  mixer.slotFilter.fill(0);
  mixer.slotEarRingL.fill(0);
  mixer.slotEarRingR.fill(0);
  mixer.slotEarWritePos.fill(0);
  mixer.slotBiquadStateL.fill(0);
  mixer.slotBiquadStateR.fill(0);
  mixer.slotShLpStateL.fill(0);
  mixer.slotShLpStateR.fill(0);
  mixer.jumpRemaining = 0;
  mixer.activeVoiceCount = 0;
  resetTailFdn(mixer.tail);
  resetEarLimiter(mixer.limiter, 1);
}

function clearSlotFilterState(mixer: SoundMixer, slot: number): void {
  const fBase = slot * 7;
  for (let k = 0; k < 7; k++) mixer.slotFilter[fBase + k] = 0;
  const rBase = slot * EAR_RING_LEN;
  for (let k = 0; k < EAR_RING_LEN; k++) {
    mixer.slotEarRingL[rBase + k] = 0;
    mixer.slotEarRingR[rBase + k] = 0;
  }
  mixer.slotEarWritePos[slot] = 0;
  const bqBase = slot * 8;
  for (let k = 0; k < 8; k++) {
    mixer.slotBiquadStateL[bqBase + k] = 0;
    mixer.slotBiquadStateR[bqBase + k] = 0;
  }
  mixer.slotShLpStateL[slot] = 0;
  mixer.slotShLpStateR[slot] = 0;
}

function refreshSlotHeadTargets(mixer: SoundMixer, slot: number, snapImmediate: number): void {
  const dirVec = mixer.dirVecScratch;
  dirVec[0] = mixer.slotDir[slot * 3]!;
  dirVec[1] = mixer.slotDir[slot * 3 + 1]!;
  dirVec[2] = mixer.slotDir[slot * 3 + 2]!;
  evaluateHeadDirection(
    dirVec,
    mixer.slotDistanceM,
    slot,
    mixer.body,
    mixer,
    mixer.sampleRate,
    mixer.output,
    mixer.head,
  );

  const baseDelay = mixer.slotBaseDelayS[slot]!;
  let dL = baseDelay + mixer.head.delayS[0]!;
  let dR = baseDelay + mixer.head.delayS[1]!;
  if (dL < 0) dL = 0;
  if (dR < 0) dR = 0;
  mixer.slotTargetDelayL[slot] = dL;
  mixer.slotTargetDelayR[slot] = dR;
  if (snapImmediate) {
    mixer.slotDelayL[slot] = dL;
    mixer.slotDelayR[slot] = dR;
  }

  mixer.slotShDelayL[slot] = mixer.head.shoulderDelayS[0]!;
  mixer.slotShDelayR[slot] = mixer.head.shoulderDelayS[1]!;
  mixer.slotShGainL[slot] = mixer.head.shoulderGain[0]!;
  mixer.slotShGainR[slot] = mixer.head.shoulderGain[1]!;

  const bandBase = slot * BANDS;
  const targ = mixer.bandTargetScratch;
  for (let b = 0; b < BANDS; b++) {
    targ[b] = mixer.slotRawBandPa[bandBase + b]! * mixer.head.bandLeft[b]!;
  }
  weightsInto(mixer.split, targ, mixer.slotTargetBandL, bandBase);

  for (let b = 0; b < BANDS; b++) {
    targ[b] = mixer.slotRawBandPa[bandBase + b]! * mixer.head.bandRight[b]!;
  }
  weightsInto(mixer.split, targ, mixer.slotTargetBandR, bandBase);

  if (snapImmediate) {
    for (let b = 0; b < BANDS; b++) {
      mixer.slotBandL[bandBase + b] = mixer.slotTargetBandL[bandBase + b]!;
      mixer.slotBandR[bandBase + b] = mixer.slotTargetBandR[bandBase + b]!;
    }
  }

  mixer.slotBiquadOn[slot] = mixer.head.biquadActive;
  if (mixer.head.biquadActive) {
    const cBase = slot * 10;
    for (let k = 0; k < 10; k++) {
      mixer.slotBiquadCoeffsL[cBase + k] = mixer.head.biquadLeft[k]!;
      mixer.slotBiquadCoeffsR[cBase + k] = mixer.head.biquadRight[k]!;
    }
  }
}

export function turnMixerHead(mixer: SoundMixer, ahead: ArrayLike<number>, up: ArrayLike<number>): void {
  updateListenerAxes(ahead, up, 0, mixer.head.axes);
  refreshActiveHeads(mixer);
}

export function setMixerOutput(mixer: SoundMixer, output: OutputMode): void {
  mixer.output = output;
  refreshActiveHeads(mixer);
}

function refreshActiveHeads(mixer: SoundMixer): void {
  for (let s = 0; s < MAX_VOICES; s++) {
    if (mixer.slotActive[s] && !mixer.slotDropping[s]) {
      refreshSlotHeadTargets(mixer, s, 0);
    }
  }
}

export function setMixerExposure(mixer: SoundMixer, referenceSplDb: number, held: number): void {
  setEarExposure(mixer.limiter, referenceSplDb, held);
}

export function setMixerClock(
  mixer: SoundMixer,
  secLo: number,
  secMid: number,
  secHi: number,
  fracS: number,
  pace: number,
  allowCrossfade: number,
): void {
  mixer.pace = Number.isFinite(pace) ? pace : 1;
  if (!mixer.clockInitialised) {
    mixer.secLo = secLo;
    mixer.secMid = secMid;
    mixer.secHi = secHi;
    mixer.fracS = fracS;
    mixer.clockInitialised = 1;
    mixer.rateTrim = 1;
    return;
  }

  const midDrift = (secHi - mixer.secHi) * CLOCK_WORD + (secMid - mixer.secMid);
  const dSec = midDrift * CLOCK_WORD + (secLo - mixer.secLo) + (fracS - mixer.fracS);
  const absDriftS = Math.abs(dSec);

  if (absDriftS < 1e-6) {
    mixer.secLo = secLo;
    mixer.secMid = secMid;
    mixer.secHi = secHi;
    mixer.fracS = fracS;
    mixer.rateTrim = 1;
    return;
  }

  if (allowCrossfade && absDriftS < 0.035) {
    let trim = 1 + 0.25 * dSec;
    if (trim < 0.996) trim = 0.996;
    if (trim > 1.004) trim = 1.004;
    mixer.rateTrim = trim;
    return;
  }

  if (allowCrossfade && absDriftS >= 0.002 && mixer.hasMedium && mixer.activeVoiceCount > 0) {
    let fadeLen = Math.round(0.006 * mixer.sampleRate);
    if (fadeLen < 32) fadeLen = 32;
    if (fadeLen > CROSSFADE_MAX) fadeLen = CROSSFADE_MAX;
    mixer.jumpRemaining = 0;
    renderEars(mixer, fadeLen);
    for (let i = 0; i < fadeLen; i++) {
      mixer.jumpLeft[i] = mixer.paLeft[i]!;
      mixer.jumpRight[i] = mixer.paRight[i]!;
    }
    mixer.jumpRemaining = fadeLen;
    mixer.jumpTotal = fadeLen;
  }

  mixer.secLo = secLo;
  mixer.secMid = secMid;
  mixer.secHi = secHi;
  mixer.fracS = fracS;
  mixer.rateTrim = 1;

  for (let s = 0; s < MAX_VOICES; s++) {
    if (mixer.slotActive[s]) {
      mixer.slotDelayL[s] = mixer.slotTargetDelayL[s]!;
      mixer.slotDelayR[s] = mixer.slotTargetDelayR[s]!;
      clearSlotFilterState(mixer, s);
      if (mixer.slotDropping[s]) mixer.slotActive[s] = 0;
      mixer.slotEnv[s] = stripsReach(mixer, s) ? mixer.slotTargetEnv[s]! : 0;
    }
  }
  resetTailFdn(mixer.tail);
}

function stripsReach(mixer: SoundMixer, slot: number): boolean {
  const from = mixer.fracS - Math.max(mixer.slotDelayL[slot]!, mixer.slotDelayR[slot]!), carry = Math.floor(from);
  return readStrips(mixer.strips, mixer.slotSourceIdx[slot]!, mixer.secLo + carry, mixer.secMid, mixer.secHi, Math.floor((from - carry) * SAMPLE_RATE_HZ), mixer.voiceStrip, STRIP_MAX);
}

export function applyPackedScene(mixer: SoundMixer, scene: PackedScene, snapNewSlots: number): void {
  mixer.hasMedium = scene.soundMps > 0 ? 1 : 0;
  if (!mixer.hasMedium) return;
  mixer.soundMps = scene.soundMps;

  const ears = scene.ears;
  mixer.body.headRadiusM = ears[6]! > 0 ? ears[6]! : HUMAN_BODY.headRadiusM;
  mixer.body.earDistanceM = ears[7]! > 0 ? ears[7]! : HUMAN_BODY.earDistanceM;
  mixer.body.earBackRad = ears[8]!;
  mixer.body.shoulder = ears[9]!;
  mixer.pinna.scale = ears[10]!;
  mixer.pinna.depth = ears[11]!;
  mixer.pinna.fold = ears[12]!;

  updateListenerAxes(ears, ears, 3, mixer.head.axes);

  for (let i = 0; i < mixer.sourceMeta.length; i++) mixer.sourceMeta[i] = scene.sourceMeta[i]!;

  configureTailFromFlat(
    mixer.tail,
    scene.tailSteps,
    scene.tailStepS,
    scene.tailSizeM,
    scene.tailDirectionShare,
    scene.tailDirX,
    scene.tailDirY,
    scene.tailDirZ,
    scene.tailHasDir,
    scene.tailEnergy,
    mixer.soundMps,
    mixer.head.axes,
  );

  let pCount = scene.pathCount;
  if (pCount > mixer.candScore.length) pCount = mixer.candScore.length;

  mixer.maskFloor.fill(0);
  for (let p = 0; p < pCount; p++) {
    mixer.candChosen[p] = 0;
    const srcIdx = scene.pathMeta[p * PATH_META_STRIDE]!;
    if (!mixer.sourceMeta[srcIdx * SOURCE_META_STRIDE + 1]) {
      mixer.candScore[p] = -1;
      continue;
    }
    const nOff = p * PATH_NUM_STRIDE;
    const sOff = srcIdx * BANDS;
    let energy = 0;
    for (let b = 0; b < BANDS; b++) {
      const amp = scene.pathNumbers[nOff + 6 + b]!, e = scene.sourcePower[sOff + b]! * amp * amp;
      energy += e;
      if (e > mixer.maskFloor[b]!) mixer.maskFloor[b] = e;
    }
    mixer.candScore[p] = Math.max(energy, Number.MIN_VALUE);
  }

  for (let b = 1; b < BANDS; b++) {
    const spreadUp = mixer.maskFloor[b - 1]! * 0.10;
    if (spreadUp > mixer.maskFloor[b]!) mixer.maskFloor[b] = spreadUp;
  }
  for (let b = BANDS - 2; b >= 0; b--) {
    const spreadDown = mixer.maskFloor[b + 1]! * 0.0158;
    if (spreadDown > mixer.maskFloor[b]!) mixer.maskFloor[b] = spreadDown;
  }

  if (pCount > MAX_VOICES) {
    for (let p = 0; p < pCount; p++) {
      if (mixer.candScore[p]! <= 0) continue;
      const srcIdx = scene.pathMeta[p * PATH_META_STRIDE]!;
      const nOff = p * PATH_NUM_STRIDE;
      const sOff = srcIdx * BANDS;
      let aboveMask = 0;
      for (let b = 0; b < BANDS; b++) {
        const amp = scene.pathNumbers[nOff + 6 + b]!, e = scene.sourcePower[sOff + b]! * amp * amp;
        if (e >= mixer.maskFloor[b]! * 0.00398) aboveMask += e;
      }
      mixer.candScore[p] = aboveMask > 0 ? aboveMask : mixer.candScore[p]! * 1e-4;
    }
  }

  let selectedCount = 0;
  for (let pick = 0; pick < MAX_VOICES && pick < pCount; pick++) {
    let bestP = -1;
    let bestVal = 0;
    for (let p = 0; p < pCount; p++) {
      if (!mixer.candChosen[p] && mixer.candScore[p]! > bestVal) {
        bestVal = mixer.candScore[p]!;
        bestP = p;
      }
    }
    if (bestP < 0) break;
    mixer.candChosen[bestP] = 1;
    selectedCount++;
  }

  for (let s = 0; s < MAX_VOICES; s++) {
    if (mixer.slotActive[s]) {
      mixer.slotDropping[s] = 1;
      mixer.slotTargetEnv[s] = 0;
    }
  }

  if (selectedCount === 0) return;

  for (let p = 0; p < pCount; p++) {
    if (!mixer.candChosen[p]) continue;
    const key = scene.pathMeta[p * PATH_META_STRIDE + 1]!;
    let matchedSlot = -1;
    for (let s = 0; s < MAX_VOICES; s++) {
      if (mixer.slotActive[s] && mixer.slotKey[s] === key && Math.abs(mixer.slotBaseDelayS[s]! - scene.pathNumbers[p * PATH_NUM_STRIDE]!) < SAME_WAY_S) {
        matchedSlot = s;
        break;
      }
    }
    if (matchedSlot >= 0) {
      mixer.candChosen[p] = 2;
      writePathToSlot(mixer, matchedSlot, scene, p, 0);
    }
  }

  for (let p = 0; p < pCount; p++) {
    if (mixer.candChosen[p] !== 1) continue;
    let targetSlot = -1;
    for (let s = 0; s < MAX_VOICES; s++) {
      if (!mixer.slotActive[s]) {
        targetSlot = s;
        break;
      }
    }
    if (targetSlot < 0) {
      let quietestEnv = Infinity;
      for (let s = 0; s < MAX_VOICES; s++) {
        if (mixer.slotDropping[s] && mixer.slotEnv[s]! < quietestEnv) {
          quietestEnv = mixer.slotEnv[s]!;
          targetSlot = s;
        }
      }
    }
    if (targetSlot >= 0) {
      clearSlotFilterState(mixer, targetSlot);
      mixer.slotActive[targetSlot] = 1;
      writePathToSlot(mixer, targetSlot, scene, p, 1);
      mixer.slotEnv[targetSlot] = snapNewSlots && stripsReach(mixer, targetSlot) ? 1 : 0;
    }
  }
}

function writePathToSlot(
  mixer: SoundMixer,
  slot: number,
  scene: PackedScene,
  pathIdx: number,
  isNewSlot: number,
): void {
  const mOff = pathIdx * PATH_META_STRIDE;
  const nOff = pathIdx * PATH_NUM_STRIDE;
  const srcIdx = scene.pathMeta[mOff]!;
  const key = scene.pathMeta[mOff + 1]!;

  mixer.slotKey[slot] = key;
  mixer.slotSourceIdx[slot] = srcIdx;
  mixer.slotFeeds[slot] = scene.pathMeta[mOff + 2]!;
  mixer.slotDropping[slot] = 0;
  mixer.slotTargetEnv[slot] = 1;

  const delayS = scene.pathNumbers[nOff]!;

  mixer.slotBaseDelayS[slot] = delayS;
  mixer.slotShift[slot] = scene.pathNumbers[nOff + 1]!;
  mixer.slotDistanceM[slot] = scene.pathNumbers[nOff + 2]!;
  mixer.slotDir[slot * 3] = scene.pathNumbers[nOff + 3]!;
  mixer.slotDir[slot * 3 + 1] = scene.pathNumbers[nOff + 4]!;
  mixer.slotDir[slot * 3 + 2] = scene.pathNumbers[nOff + 5]!;

  const slotBandBase = slot * BANDS;
  for (let b = 0; b < BANDS; b++) {
    mixer.slotRawBandPa[slotBandBase + b] = scene.pathNumbers[nOff + 6 + b]!;
  }

  refreshSlotHeadTargets(mixer, slot, isNewSlot);
}

function readEarRingLinear(ring: Float32Array, ringBase: number, writeIdx: number, delaySamples: number): number {
  if (delaySamples <= 0) return ring[ringBase + writeIdx]!;
  let d = delaySamples;
  if (d > EAR_RING_LEN - 2) d = EAR_RING_LEN - 2;
  const dInt = d | 0;
  const mu = d - dInt;
  const i0 = (writeIdx - dInt) & EAR_RING_MASK;
  const i1 = (i0 - 1) & EAR_RING_MASK;
  const y0 = ring[ringBase + i0]!;
  return y0 + mu * (ring[ringBase + i1]! - y0);
}

function renderEars(mixer: SoundMixer, count: number): void {
  const paL = mixer.paLeft;
  const paR = mixer.paRight;
  const feed = mixer.lateFeed;
  for (let i = 0; i < count; i++) {
    paL[i] = 0;
    paR[i] = 0;
    feed[i] = 0;
  }

  const sr = mixer.sampleRate;
  const sampleDtS = (mixer.pace * mixer.rateTrim) / mixer.sampleRate;
  const blockUniverseDtS = count * sampleDtS;
  const invCount = 1 / count;
  const maxEnvStep = 1 / Math.max(32, Math.round(HAND_OVER_S * mixer.sampleRate));

  const sp0 = mixer.split.keeps[0]!;
  const sp1 = mixer.split.keeps[1]!;
  const sp2 = mixer.split.keeps[2]!;
  const sp3 = mixer.split.keeps[3]!;
  const sp4 = mixer.split.keeps[4]!;
  const sp5 = mixer.split.keeps[5]!;
  const sp6 = mixer.split.keeps[6]!;
  const shAlpha = mixer.shoulderLpCoeff;
  const strip = mixer.voiceStrip;
  const ringL = mixer.slotEarRingL;
  const ringR = mixer.slotEarRingR;

  const secLo = mixer.secLo;
  const secMid = mixer.secMid;
  const secHi = mixer.secHi;
  const baseFracS = mixer.fracS;

  let activeVoices = 0;
  let ops = 0;

  for (let slot = 0; slot < MAX_VOICES; slot++) {
    if (!mixer.slotActive[slot]) continue;
    const srcIdx = mixer.slotSourceIdx[slot]!;

    activeVoices++;
    let env = mixer.slotEnv[slot]!;

    const shift = mixer.slotShift[slot]!;
    const kinematicDeltaS = (1 - shift) * blockUniverseDtS;

    const startDelayL = mixer.slotDelayL[slot]!;
    const startDelayR = mixer.slotDelayR[slot]!;
    const wantStartL = mixer.slotTargetDelayL[slot]!;
    const wantStartR = mixer.slotTargetDelayR[slot]!;

    let endDelayL = wantStartL + kinematicDeltaS;
    let endDelayR = wantStartR + kinematicDeltaS;
    if (endDelayL < 0) endDelayL = 0;
    if (endDelayR < 0) endDelayR = 0;
    const dDelayL = (endDelayL - startDelayL) * invCount;
    const dDelayR = (endDelayR - startDelayR) * invCount;

    const startFirstS = startDelayL <= startDelayR ? startDelayL : startDelayR;
    const endFirstS = endDelayL <= endDelayR ? endDelayL : endDelayR;
    const dFirstS = (endFirstS - startFirstS) * invCount;

    const shDelaySamplesL = mixer.slotShDelayL[slot]! * sr;
    const shDelaySamplesR = mixer.slotShDelayR[slot]! * sr;
    const shGainL = mixer.slotShGainL[slot]!;
    const shGainR = mixer.slotShGainR[slot]!;
    const hasShL = shGainL > 1e-4 ? 1 : 0;
    const hasShR = shGainR > 1e-4 ? 1 : 0;
    let shStateL = mixer.slotShLpStateL[slot]!;
    let shStateR = mixer.slotShLpStateR[slot]!;

    const emit0 = baseFracS - startFirstS;
    const emit1 = baseFracS + (count - 1) * sampleDtS - (startFirstS + (count - 1) * dFirstS);
    const minEmitS = emit0 <= emit1 ? emit0 : emit1;
    const maxEmitS = emit0 >= emit1 ? emit0 : emit1;

    const baseCarry = Math.floor(minEmitS);
    const baseSub = Math.floor((minEmitS - baseCarry) * SAMPLE_RATE_HZ) - 2;
    const stripOriginS = baseCarry + baseSub / SAMPLE_RATE_HZ;
    const spanSamples = Math.ceil((maxEmitS - stripOriginS) * SAMPLE_RATE_HZ) + 4;
    const aheadSamples = Math.ceil(2 * HAND_OVER_S * SAMPLE_RATE_HZ * Math.abs(mixer.pace));
    const whole = spanSamples + aheadSamples <= STRIP_MAX && readStrips(mixer.strips, srcIdx, secLo + baseCarry, secMid, secHi, baseSub, strip, spanSamples + aheadSamples);
    if (spanSamples > STRIP_MAX) strip.fill(0);
    else if (spanSamples + aheadSamples > STRIP_MAX) readStrips(mixer.strips, srcIdx, secLo + baseCarry, secMid, secHi, baseSub, strip, spanSamples);
    const targetEnv = whole && mixer.pace !== 0 ? mixer.slotTargetEnv[slot]! : 0;

    const bBase = slot * BANDS;
    const b0L = mixer.slotBandL[bBase]!, d0L = (mixer.slotTargetBandL[bBase]! - b0L) * invCount;
    const b1L = mixer.slotBandL[bBase + 1]!, d1L = (mixer.slotTargetBandL[bBase + 1]! - b1L) * invCount;
    const b2L = mixer.slotBandL[bBase + 2]!, d2L = (mixer.slotTargetBandL[bBase + 2]! - b2L) * invCount;
    const b3L = mixer.slotBandL[bBase + 3]!, d3L = (mixer.slotTargetBandL[bBase + 3]! - b3L) * invCount;
    const b4L = mixer.slotBandL[bBase + 4]!, d4L = (mixer.slotTargetBandL[bBase + 4]! - b4L) * invCount;
    const b5L = mixer.slotBandL[bBase + 5]!, d5L = (mixer.slotTargetBandL[bBase + 5]! - b5L) * invCount;
    const b6L = mixer.slotBandL[bBase + 6]!, d6L = (mixer.slotTargetBandL[bBase + 6]! - b6L) * invCount;
    const b7L = mixer.slotBandL[bBase + 7]!, d7L = (mixer.slotTargetBandL[bBase + 7]! - b7L) * invCount;

    const b0R = mixer.slotBandR[bBase]!, d0R = (mixer.slotTargetBandR[bBase]! - b0R) * invCount;
    const b1R = mixer.slotBandR[bBase + 1]!, d1R = (mixer.slotTargetBandR[bBase + 1]! - b1R) * invCount;
    const b2R = mixer.slotBandR[bBase + 2]!, d2R = (mixer.slotTargetBandR[bBase + 2]! - b2R) * invCount;
    const b3R = mixer.slotBandR[bBase + 3]!, d3R = (mixer.slotTargetBandR[bBase + 3]! - b3R) * invCount;
    const b4R = mixer.slotBandR[bBase + 4]!, d4R = (mixer.slotTargetBandR[bBase + 4]! - b4R) * invCount;
    const b5R = mixer.slotBandR[bBase + 5]!, d5R = (mixer.slotTargetBandR[bBase + 5]! - b5R) * invCount;
    const b6R = mixer.slotBandR[bBase + 6]!, d6R = (mixer.slotTargetBandR[bBase + 6]! - b6R) * invCount;
    const b7R = mixer.slotBandR[bBase + 7]!, d7R = (mixer.slotTargetBandR[bBase + 7]! - b7R) * invCount;

    const fBase = slot * 7;
    const flt = mixer.slotFilter;
    let f0 = flt[fBase]!, f1 = flt[fBase + 1]!, f2 = flt[fBase + 2]!, f3 = flt[fBase + 3]!;
    let f4 = flt[fBase + 4]!, f5 = flt[fBase + 5]!, f6 = flt[fBase + 6]!;

    const useBq = mixer.slotBiquadOn[slot]!;
    const cBase = slot * 10;
    const qBase = slot * 8;
    const bqCL = mixer.slotBiquadCoeffsL;
    const bqCR = mixer.slotBiquadCoeffsR;
    const bqSL = mixer.slotBiquadStateL;
    const bqSR = mixer.slotBiquadStateR;

    let ql0 = bqSL[qBase]!, ql1 = bqSL[qBase + 1]!, ql2 = bqSL[qBase + 2]!, ql3 = bqSL[qBase + 3]!;
    let ql4 = bqSL[qBase + 4]!, ql5 = bqSL[qBase + 5]!, ql6 = bqSL[qBase + 6]!, ql7 = bqSL[qBase + 7]!;

    let qr0 = bqSR[qBase]!, qr1 = bqSR[qBase + 1]!, qr2 = bqSR[qBase + 2]!, qr3 = bqSR[qBase + 3]!;
    let qr4 = bqSR[qBase + 4]!, qr5 = bqSR[qBase + 5]!, qr6 = bqSR[qBase + 6]!, qr7 = bqSR[qBase + 7]!;

    const cl0 = bqCL[cBase]!, cl1 = bqCL[cBase + 1]!, cl2 = bqCL[cBase + 2]!, cl3 = bqCL[cBase + 3]!, cl4 = bqCL[cBase + 4]!;
    const cl5 = bqCL[cBase + 5]!, cl6 = bqCL[cBase + 6]!, cl7 = bqCL[cBase + 7]!, cl8 = bqCL[cBase + 8]!, cl9 = bqCL[cBase + 9]!;

    const cr0 = bqCR[cBase]!, cr1 = bqCR[cBase + 1]!, cr2 = bqCR[cBase + 2]!, cr3 = bqCR[cBase + 3]!, cr4 = bqCR[cBase + 4]!;
    const cr5 = bqCR[cBase + 5]!, cr6 = bqCR[cBase + 6]!, cr7 = bqCR[cBase + 7]!, cr8 = bqCR[cBase + 8]!, cr9 = bqCR[cBase + 9]!;

    const basePosFirst = (baseFracS - startFirstS - stripOriginS) * SAMPLE_RATE_HZ;
    const stepPosFirst = spanSamples > STRIP_MAX ? 0 : (sampleDtS - dFirstS) * SAMPLE_RATE_HZ;
    const feeds = mixer.slotFeeds[slot]!;
    const ringBase = slot * EAR_RING_LEN;
    let wp = mixer.slotEarWritePos[slot]!;

    for (let i = 0; i < count; i++) {
      if (env < targetEnv) {
        env += maxEnvStep;
        if (env > targetEnv) env = targetEnv;
      } else if (env > targetEnv) {
        env -= maxEnvStep;
        if (env < targetEnv) env = targetEnv;
      }

      const pos = spanSamples > STRIP_MAX ? 2 : basePosFirst + i * stepPosFirst;
      const idx = pos | 0;
      const mu = pos - idx;
      const ym1 = strip[idx - 1]!, y0 = strip[idx]!, y1 = strip[idx + 1]!, y2 = strip[idx + 2]!;
      const k2 = 0.5 * (y1 + ym1) - y0;
      const k3 = (y2 - ym1) * 0.16666666666666666 + 0.5 * (y0 - y1);
      const k1 = y1 - y0 - k2 - k3;
      const x = y0 + mu * (k1 + mu * (k2 + mu * k3));
      if (feeds) feed[i] = feed[i]! + x * env;

      let u = x;
      f6 += sp6 * (u - f6); const band7 = u - f6; u = f6;
      f5 += sp5 * (u - f5); const band6 = u - f5; u = f5;
      f4 += sp4 * (u - f4); const band5 = u - f4; u = f4;
      f3 += sp3 * (u - f3); const band4 = u - f3; u = f3;
      f2 += sp2 * (u - f2); const band3 = u - f2; u = f2;
      f1 += sp1 * (u - f1); const band2 = u - f1; u = f1;
      f0 += sp0 * (u - f0); const band1 = u - f0; const band0 = f0;

      const step = i + 1;
      const preL =
        (b0L + step * d0L) * band0 + (b1L + step * d1L) * band1 +
        (b2L + step * d2L) * band2 + (b3L + step * d3L) * band3 +
        (b4L + step * d4L) * band4 + (b5L + step * d5L) * band5 +
        (b6L + step * d6L) * band6 + (b7L + step * d7L) * band7;

      const preR =
        (b0R + step * d0R) * band0 + (b1R + step * d1R) * band1 +
        (b2R + step * d2R) * band2 + (b3R + step * d3R) * band3 +
        (b4R + step * d4R) * band4 + (b5R + step * d5R) * band5 +
        (b6R + step * d6R) * band6 + (b7R + step * d7R) * band7;

      ringL[ringBase + wp] = preL;
      ringR[ringBase + wp] = preR;

      const curFirst = startFirstS + i * dFirstS;
      const lagSamplesL = ((startDelayL + i * dDelayL) - curFirst) * sr;
      const lagSamplesR = ((startDelayR + i * dDelayR) - curFirst) * sr;

      let sumL = lagSamplesL > 1e-6 ? readEarRingLinear(ringL, ringBase, wp, lagSamplesL) : preL;
      let sumR = lagSamplesR > 1e-6 ? readEarRingLinear(ringR, ringBase, wp, lagSamplesR) : preR;

      if (hasShL) {
        const shL = readEarRingLinear(ringL, ringBase, wp, lagSamplesL + shDelaySamplesL);
        shStateL += shAlpha * (shL - shStateL);
        sumL += shGainL * shStateL;
      }
      if (hasShR) {
        const shR = readEarRingLinear(ringR, ringBase, wp, lagSamplesR + shDelaySamplesR);
        shStateR += shAlpha * (shR - shStateR);
        sumR += shGainR * shStateR;
      }

      wp = (wp + 1) & EAR_RING_MASK;

      if (useBq) {
        let y = cl0 * sumL + cl1 * ql0 + cl2 * ql1 - cl3 * ql2 - cl4 * ql3;
        ql1 = ql0; ql0 = sumL; ql3 = ql2; ql2 = y; sumL = y;
        y = cl5 * sumL + cl6 * ql4 + cl7 * ql5 - cl8 * ql6 - cl9 * ql7;
        ql5 = ql4; ql4 = sumL; ql7 = ql6; ql6 = y; sumL = y;

        y = cr0 * sumR + cr1 * qr0 + cr2 * qr1 - cr3 * qr2 - cr4 * qr3;
        qr1 = qr0; qr0 = sumR; qr3 = qr2; qr2 = y; sumR = y;
        y = cr5 * sumR + cr6 * qr4 + cr7 * qr5 - cr8 * qr6 - cr9 * qr7;
        qr5 = qr4; qr4 = sumR; qr7 = qr6; qr6 = y; sumR = y;
      }

      paL[i] = paL[i]! + sumL * env;
      paR[i] = paR[i]! + sumR * env;
    }

    mixer.slotEarWritePos[slot] = wp;

    flt[fBase] = f0; flt[fBase + 1] = f1; flt[fBase + 2] = f2; flt[fBase + 3] = f3;
    flt[fBase + 4] = f4; flt[fBase + 5] = f5; flt[fBase + 6] = f6;

    if (useBq) {
      bqSL[qBase] = ql0; bqSL[qBase + 1] = ql1; bqSL[qBase + 2] = ql2; bqSL[qBase + 3] = ql3;
      bqSL[qBase + 4] = ql4; bqSL[qBase + 5] = ql5; bqSL[qBase + 6] = ql6; bqSL[qBase + 7] = ql7;

      bqSR[qBase] = qr0; bqSR[qBase + 1] = qr1; bqSR[qBase + 2] = qr2; bqSR[qBase + 3] = qr3;
      bqSR[qBase + 4] = qr4; bqSR[qBase + 5] = qr5; bqSR[qBase + 6] = qr6; bqSR[qBase + 7] = qr7;
    }

    ops += count * (useBq ? 64 : 44);

    mixer.slotEnv[slot] = env;
    mixer.slotDelayL[slot] = endDelayL;
    mixer.slotDelayR[slot] = endDelayR;
    mixer.slotTargetDelayL[slot] = endDelayL;
    mixer.slotTargetDelayR[slot] = endDelayR;
    mixer.slotBaseDelayS[slot] = mixer.slotBaseDelayS[slot]! + kinematicDeltaS;
    if (mixer.slotBaseDelayS[slot]! < 0) mixer.slotBaseDelayS[slot] = 0;

    mixer.slotShLpStateL[slot] = shStateL;
    mixer.slotShLpStateR[slot] = shStateR;

    for (let b = 0; b < BANDS; b++) {
      mixer.slotBandL[bBase + b] = mixer.slotTargetBandL[bBase + b]!;
      mixer.slotBandR[bBase + b] = mixer.slotTargetBandR[bBase + b]!;
    }

    if (mixer.slotDropping[slot] && env <= 1e-6) {
      mixer.slotActive[slot] = 0;
      mixer.slotDropping[slot] = 0;
      mixer.slotEnv[slot] = 0;
    }
  }

  if (mixer.tail.active) {
    addTail(mixer.tail, feed, paL, paR, count, mixer.output === 'mono');
    ops += count * 76;
  }

  mixer.activeVoiceCount = activeVoices;
  mixer.opsLastBlock = ops;
}

function advanceMixerTime(mixer: SoundMixer, count: number): void {
  const dtS = (count * mixer.pace * mixer.rateTrim) / mixer.sampleRate;
  const nextFrac = mixer.fracS + dtS;
  const carry = Math.floor(nextFrac);
  mixer.fracS = nextFrac - carry;
  if (carry !== 0) {
    const low = mixer.secLo + carry, carryMid = Math.floor(low / CLOCK_WORD);
    const mid = mixer.secMid + carryMid, carryHi = Math.floor(mid / CLOCK_WORD);
    mixer.secLo = low - carryMid * CLOCK_WORD;
    mixer.secMid = mid - carryHi * CLOCK_WORD;
    mixer.secHi += carryHi;
  }
}

function silence(mixer: SoundMixer, outLeft: Float32Array, outRight: Float32Array, count: number): void {
  if (mixer.soundMps > 0) {
    resetMixer(mixer);
    mixer.tail.active = 0;
    mixer.soundMps = 0;
  }
  for (let i = 0; i < count; i++) {
    outLeft[i] = 0;
    outRight[i] = 0;
    mixer.paLeft[i] = 0;
    mixer.paRight[i] = 0;
  }
  mixer.masterGain = 0;
  mixer.limiter.lastSplDb = -Infinity;
  mixer.limiter.lastLeftSplDb = -Infinity;
  mixer.limiter.lastRightSplDb = -Infinity;
  mixer.opsLastBlock = count * 2;
}

function blendLeap(mixer: SoundMixer, count: number): void {
  const total = mixer.jumpTotal, offset = total - mixer.jumpRemaining, span = Math.min(mixer.jumpRemaining, count);
  for (let i = 0; i < span; i++) {
    const w = 0.5 * (1 - Math.cos((Math.PI * (offset + i + 1)) / total));
    mixer.paLeft[i] = (1 - w) * mixer.jumpLeft[offset + i]! + w * mixer.paLeft[i]!;
    mixer.paRight[i] = (1 - w) * mixer.jumpRight[offset + i]! + w * mixer.paRight[i]!;
  }
  mixer.jumpRemaining -= span;
}

function applyMaster(mixer: SoundMixer, outLeft: Float32Array, outRight: Float32Array, count: number): void {
  const end = mixer.hasMedium ? mixer.targetMasterGain : 0, step = 1 / (MASTER_S * mixer.sampleRate);
  let g = mixer.masterGain;
  if (g === 1 && end === 1) return;
  for (let i = 0; i < count; i++) {
    g = g < end ? Math.min(end, g + step) : Math.max(end, g - step);
    outLeft[i] = outLeft[i]! * g;
    outRight[i] = outRight[i]! * g;
  }
  mixer.masterGain = g;
}

export function mixBlock(mixer: SoundMixer, outLeft: Float32Array, outRight: Float32Array, count: number): void {
  if (!mixer.hasMedium && (mixer.masterGain === 0 || (mixer.activeVoiceCount === 0 && !mixer.tail.active))) {
    silence(mixer, outLeft, outRight, count);
  } else {
    renderEars(mixer, count);
    if (mixer.jumpRemaining > 0) blendLeap(mixer, count);
    processEarAndLimitBlock(mixer.limiter, mixer.paLeft, mixer.paRight, outLeft, outRight, count);
    mixer.opsLastBlock += count * 18;
    applyMaster(mixer, outLeft, outRight, count);
  }
  advanceMixerTime(mixer, count);
}

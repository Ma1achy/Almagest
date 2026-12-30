import { stripsReach } from './strips/cache.hot';
import { BANDS, clearSlotFilterState, weightsInto } from './bands.hot';
import type { OutputMode } from '../room/faces';
import { evaluateHeadDirection, HUMAN_BODY, updateListenerAxes } from './head.hot';
import { setEarExposure } from './limiter.hot';
import { configureTailFromFlat } from './tail.hot';
import { MAX_VOICES, PATH_META_STRIDE, PATH_NUM_STRIDE, SOURCE_META_STRIDE, type PackedScene, type SoundMixer } from './state';

// source: PRIOR: a way whose length leaps by more than 2 ms between two scenes is a new way, handed over, not a stretched old one.
const SAME_WAY_S = 0.002;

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

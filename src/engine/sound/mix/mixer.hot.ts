import { SAMPLE_RATE_HZ } from '../../../makers/shared/sound/time';
import { BANDS, EAR_RING_MASK, EAR_RING_LEN, clearSlotFilterState, readEarRingLinear } from './bands.hot';
import { processEarAndLimitBlock, resetEarLimiter } from './limiter.hot';
import { CLOCK_WORD, readStrips, STRIP_MAX, stripsReach, advanceMixerTime } from './strips/cache.hot';
import { addTail, resetTailFdn } from './tail.hot';
import { CROSSFADE_MAX, MAX_VOICES, type SoundMixer } from './state';

export { makeMixer, MAX_SOURCES, MAX_VOICES, type SoundMixer } from './state';
export { applyPackedScene, setMixerExposure, setMixerOutput, turnMixerHead } from './voices';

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

const HAND_OVER_S = 0.008;
const MASTER_S = 0.02;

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

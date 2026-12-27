import type { Decibels, Hertz, Pascals } from '../room/faces';

// source: ISO 1683 reference pressure 20 uPa; Moore 2012 An Introduction to the Psychology of Hearing (acoustic reflex ~100-150 ms)
export const SPL_REF_PA = 2e-5;
const DEFAULT_REF_SPL_DB = 84;
const MIN_REF_SPL_DB = 54;
const MAX_REF_SPL_DB = 134;
const HEADROOM_DB = 18;
const SILENCE_FLOOR_DB = 32;

const LOOKAHEAD_MAX = 128;
const LOOK_MASK = LOOKAHEAD_MAX - 1;
const THRESHOLD = 0.85;
const CEILING = 0.98;
const KNEE = CEILING - THRESHOLD;

export interface EarLimiter {
  sampleRate: Hertz;
  referenceSplDb: Decibels;
  held: number;
  lastSplDb: Decibels;
  lastLeftSplDb: Decibels;
  lastRightSplDb: Decibels;
  prevPaToUnit: number;
  lookSamples: number;
  lookPos: number;
  lookLeft: Float32Array;
  lookRight: Float32Array;
  fastGain: number;
  slowGain: number;
  sustainLoad: number;
  lastGainReductionDb: Decibels;
}

function splToScale(refSplDb: Decibels): number {
  const fullScalePa = SPL_REF_PA * (10 ** (refSplDb / 20));
  return fullScalePa > 0 ? 1 / fullScalePa : 0;
}

export function makeEarLimiter(sampleRate: Hertz): EarLimiter {
  const sr = sampleRate;
  let look = Math.round(0.0015 * sr);
  if (look < 8) look = 8;
  if (look > LOOKAHEAD_MAX - 4) look = LOOKAHEAD_MAX - 4;
  return {
    sampleRate: sr,
    referenceSplDb: DEFAULT_REF_SPL_DB,
    held: 0,
    lastSplDb: -Infinity,
    lastLeftSplDb: -Infinity,
    lastRightSplDb: -Infinity,
    prevPaToUnit: splToScale(DEFAULT_REF_SPL_DB),
    lookSamples: look,
    lookPos: 0,
    lookLeft: new Float32Array(LOOKAHEAD_MAX),
    lookRight: new Float32Array(LOOKAHEAD_MAX),
    fastGain: 1,
    slowGain: 1,
    sustainLoad: 0,
    lastGainReductionDb: 0,
  };
}

export function resetEarLimiter(lim: EarLimiter, flushLookahead: number): void {
  lim.fastGain = 1;
  lim.slowGain = 1;
  lim.sustainLoad = 0;
  lim.lastGainReductionDb = 0;
  lim.prevPaToUnit = splToScale(lim.referenceSplDb);
  if (flushLookahead) {
    lim.lookLeft.fill(0);
    lim.lookRight.fill(0);
    lim.lookPos = 0;
  }
}

export function setEarExposure(lim: EarLimiter, referenceSplDb: Decibels, held: number): void {
  if (Number.isFinite(referenceSplDb)) {
    let clamped = referenceSplDb;
    if (clamped < MIN_REF_SPL_DB) clamped = MIN_REF_SPL_DB;
    if (clamped > MAX_REF_SPL_DB) clamped = MAX_REF_SPL_DB;
    lim.referenceSplDb = clamped;
  }
  lim.held = held ? 1 : 0;
}

export function rmsToDb(rmsPa: Pascals): Decibels {
  return rmsPa > 0 ? 20 * Math.log10(rmsPa / SPL_REF_PA) : -Infinity;
}

export function processEarAndLimitBlock(
  lim: EarLimiter,
  leftPa: Float32Array,
  rightPa: Float32Array,
  outLeft: Float32Array,
  outRight: Float32Array,
  count: number,
): void {
  if (count <= 0) return;

  let sumL2 = 0;
  let sumR2 = 0;
  for (let i = 0; i < count; i++) {
    const l = leftPa[i]!;
    const r = rightPa[i]!;
    sumL2 += l * l;
    sumR2 += r * r;
  }
  const rmsL = Math.sqrt(sumL2 / count);
  const rmsR = Math.sqrt(sumR2 / count);
  const rmsBoth = Math.sqrt(0.5 * (sumL2 + sumR2) / count);

  lim.lastLeftSplDb = rmsToDb(rmsL);
  lim.lastRightSplDb = rmsToDb(rmsR);
  lim.lastSplDb = rmsToDb(rmsBoth);

  const dtBlockS = count / lim.sampleRate;
  if (!lim.held && lim.lastSplDb > SILENCE_FLOOR_DB && Number.isFinite(lim.lastSplDb)) {
    let wantRefDb = lim.lastSplDb + HEADROOM_DB;
    if (wantRefDb < MIN_REF_SPL_DB) wantRefDb = MIN_REF_SPL_DB;
    if (wantRefDb > MAX_REF_SPL_DB) wantRefDb = MAX_REF_SPL_DB;
    const tauS = wantRefDb > lim.referenceSplDb ? 0.12 : 1.8;
    const alpha = 1 - Math.exp(-dtBlockS / tauS);
    lim.referenceSplDb += alpha * (wantRefDb - lim.referenceSplDb);
  }

  const startScale = lim.prevPaToUnit;
  const endScale = splToScale(lim.referenceSplDb);
  const dScale = (endScale - startScale) / count;
  lim.prevPaToUnit = endScale;

  const fastRel = Math.exp(-1 / (0.015 * lim.sampleRate));
  const slowRel = Math.exp(-1 / (0.240 * lim.sampleRate));
  const loadRise = 1 - Math.exp(-1 / (0.045 * lim.sampleRate));
  const loadFall = Math.exp(-1 / (0.120 * lim.sampleRate));
  const attackStep = 1 / Math.max(1, lim.lookSamples);

  let minGain = 1;
  let scale = startScale;

  for (let i = 0; i < count; i++) {
    scale += dScale;
    const inL = leftPa[i]! * scale;
    const inR = rightPa[i]! * scale;

    const wp = lim.lookPos;
    const rp = (wp - lim.lookSamples) & LOOK_MASK;
    const outSampleL = lim.lookLeft[rp]!;
    const outSampleR = lim.lookRight[rp]!;
    lim.lookLeft[wp] = inL;
    lim.lookRight[wp] = inR;
    lim.lookPos = (wp + 1) & LOOK_MASK;
    const peakAhead = Math.max(Math.abs(inL), Math.abs(inR), Math.abs(outSampleL), Math.abs(outSampleR));

    let needGain = 1;
    if (peakAhead > THRESHOLD) {
      const softCeiling = THRESHOLD + KNEE * Math.tanh((peakAhead - THRESHOLD) / KNEE);
      needGain = softCeiling / peakAhead;
      lim.sustainLoad += loadRise * (1 - lim.sustainLoad);
    } else {
      lim.sustainLoad *= loadFall;
    }

    if (needGain < lim.fastGain) {
      lim.fastGain = Math.max(needGain, lim.fastGain - (lim.fastGain - needGain) * attackStep * 2.2);
    } else {
      lim.fastGain = 1 - (1 - lim.fastGain) * fastRel;
    }

    if (lim.sustainLoad > 0.35 && needGain < lim.slowGain) {
      lim.slowGain += 0.08 * (needGain - lim.slowGain);
    } else {
      lim.slowGain = 1 - (1 - lim.slowGain) * slowRel;
    }

    let g = lim.fastGain < lim.slowGain ? lim.fastGain : lim.slowGain;
    const absL = Math.abs(outSampleL);
    const absR = Math.abs(outSampleR);
    const outPeak = absL >= absR ? absL : absR;
    if (outPeak * g > CEILING) g = CEILING / outPeak;
    if (g < minGain) minGain = g;

    outLeft[i] = outSampleL * g;
    outRight[i] = outSampleR * g;
  }

  lim.lastGainReductionDb = minGain < 1 ? 20 * Math.log10(minGain) : 0;
}

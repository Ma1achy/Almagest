import { BANDS, makeSplitter, weightsInto, type Splitter } from './bands.hot';
import type { Hertz } from '../room/faces';

// source: Jot and Chaigne 1991 AES 90th Convention, 8-line orthogonal Hadamard Feedback Delay Network
const FDN_LINES = 8;
const MAX_LINE_LEN = 32768;
const LINE_MASK = MAX_LINE_LEN - 1;
const INV_SQRT8 = 1 / Math.sqrt(8);

const LINE_RATIOS = new Float64Array([0.67, 0.76, 0.87, 0.97, 1.09, 1.22, 1.37, 1.53]);
const PRIME_OFFSETS = new Int32Array([3, 7, 11, 17, 23, 29, 37, 43]);

export interface TailFdn {
  active: number;
  sampleRate: Hertz;
  buffers: Float32Array;
  writePos: Int32Array;
  delays: Int32Array;
  split: Splitter;
  loopLowCoeff: number;
  loopHighCoeff: number;
  loopState: Float64Array;
  inFilterState: Float64Array;
  inBandGain: Float64Array;
  inWeights: Float64Array;
  fbBandGain: Float64Array;
  fbZoneGain: Float64Array;
  diffuseShare: number;
  dirGainLeft: number;
  dirGainRight: number;
  scratchRead: Float64Array;
  scratchMix: Float64Array;
}

export function makeTailFdn(sampleRate: Hertz = 48000): TailFdn {
  return {
    active: 0,
    sampleRate,
    buffers: new Float32Array(FDN_LINES * MAX_LINE_LEN),
    writePos: new Int32Array(FDN_LINES),
    delays: new Int32Array(FDN_LINES),
    split: makeSplitter(sampleRate),
    loopLowCoeff: 1 - Math.exp((-2 * Math.PI * 250) / sampleRate),
    loopHighCoeff: 1 - Math.exp((-2 * Math.PI * 2500) / sampleRate),
    loopState: new Float64Array(FDN_LINES * 2),
    inFilterState: new Float64Array(BANDS - 1),
    inBandGain: new Float64Array(BANDS),
    inWeights: new Float64Array(BANDS),
    fbBandGain: new Float64Array(FDN_LINES * BANDS),
    fbZoneGain: new Float64Array(FDN_LINES * 3),
    diffuseShare: 1,
    dirGainLeft: 0.7071067811865476,
    dirGainRight: 0.7071067811865476,
    scratchRead: new Float64Array(FDN_LINES),
    scratchMix: new Float64Array(FDN_LINES),
  };
}

export function resetTailFdn(fdn: TailFdn): void {
  fdn.buffers.fill(0);
  fdn.loopState.fill(0);
  fdn.inFilterState.fill(0);
  fdn.writePos.fill(0);
}

export function configureTailFromFlat(
  fdn: TailFdn,
  steps: number,
  stepS: number,
  sizeM: number,
  directionShare: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  hasDir: number,
  energyFlat: Float64Array,
  soundMps: number,
  listenerAxes: Float64Array,
): void {
  if (!(soundMps > 0) || steps <= 0 || !(stepS > 0)) {
    fdn.active = 0;
    fdn.inBandGain.fill(0);
    return;
  }

  let meanTransitS = sizeM > 0 ? sizeM / soundMps : 0.035;
  if (meanTransitS < 0.006) meanTransitS = 0.006;
  if (meanTransitS > 0.20) meanTransitS = 0.20;

  for (let i = 0; i < FDN_LINES; i++) {
    let samples = Math.round(meanTransitS * LINE_RATIOS[i]! * fdn.sampleRate) | 1;
    samples += PRIME_OFFSETS[i]! * 2;
    if (samples < 31) samples = 31 + PRIME_OFFSETS[i]!;
    if (samples > MAX_LINE_LEN - 8) samples = MAX_LINE_LEN - 9 - PRIME_OFFSETS[i]!;
    fdn.delays[i] = samples;
  }

  let anyEnergy = 0;
  for (let b = 0; b < BANDS; b++) {
    let totalE = 0;
    let momentE = 0;
    for (let k = 0; k < steps; k++) {
      const val = energyFlat[k * BANDS + b]!;
      const e = val > 0 ? val : 0;
      totalE += e;
      momentE += (k + 0.5) * stepS * e;
    }
    if (!(totalE > 1e-18)) {
      fdn.inBandGain[b] = 0;
      for (let i = 0; i < FDN_LINES; i++) fdn.fbBandGain[i * BANDS + b] = 0;
      continue;
    }
    anyEnergy = 1;
    let tauDecayS = momentE / totalE;
    if (tauDecayS < 0.015) tauDecayS = 0.015;
    if (tauDecayS > 12) tauDecayS = 12;
    const gamma = 1 / tauDecayS;

    let meanG2 = 0;
    for (let i = 0; i < FDN_LINES; i++) {
      const lineS = fdn.delays[i]! / fdn.sampleRate;
      let g = Math.exp(-0.5 * gamma * lineS);
      if (g > 0.992) g = 0.992;
      fdn.fbBandGain[i * BANDS + b] = g;
      meanG2 += g * g;
    }
    meanG2 /= FDN_LINES;
    // source: each ear takes a quarter of four of the eight lines, each of which gives back in^2 g^2 / (1 - g^2) in all.
    fdn.inBandGain[b] = Math.sqrt(totalE * (1 - meanG2) / meanG2);
  }

  fdn.active = anyEnergy;
  weightsInto(fdn.split, fdn.inBandGain, fdn.inWeights, 0);
  for (let i = 0; i < FDN_LINES; i++) {
    const bOff = i * BANDS;
    const zOff = i * 3;
    fdn.fbZoneGain[zOff] = 0.5 * (fdn.fbBandGain[bOff]! + fdn.fbBandGain[bOff + 1]!);
    fdn.fbZoneGain[zOff + 1] = (fdn.fbBandGain[bOff + 2]! + fdn.fbBandGain[bOff + 3]! + fdn.fbBandGain[bOff + 4]!) / 3;
    fdn.fbZoneGain[zOff + 2] = (fdn.fbBandGain[bOff + 5]! + fdn.fbBandGain[bOff + 6]! + fdn.fbBandGain[bOff + 7]!) / 3;
  }
  let dirShare = directionShare;
  if (dirShare < 0) dirShare = 0; else if (dirShare > 1) dirShare = 1;
  fdn.diffuseShare = 1 - dirShare;

  if (hasDir && dirShare > 0) {
    const localRight = dirX * listenerAxes[0]! + dirY * listenerAxes[1]! + dirZ * listenerAxes[2]!;
    const clamped = localRight < -1 ? -1 : localRight > 1 ? 1 : localRight;
    const angle = 0.25 * Math.PI * (1 + clamped);
    fdn.dirGainLeft = Math.cos(angle);
    fdn.dirGainRight = Math.sin(angle);
  } else {
    fdn.dirGainLeft = 0.7071067811865476;
    fdn.dirGainRight = 0.7071067811865476;
  }
}

export function addTail(fdn: TailFdn, feed: Float32Array, outLeft: Float32Array, outRight: Float32Array, count: number, mono: boolean): void {
  const read = fdn.scratchRead;
  const mix = fdn.scratchMix;
  const bufs = fdn.buffers;
  const wPos = fdn.writePos;
  const delays = fdn.delays;
  const lState = fdn.loopState;
  const zGain = fdn.fbZoneGain;
  const aLow = fdn.loopLowCoeff;
  const aHigh = fdn.loopHighCoeff;

  const { split: { keeps }, inFilterState, inWeights } = fdn, diffuse = fdn.diffuseShare, aimed = 1 - diffuse;

  for (let n = 0; n < count; n++) {
    let rest = feed[n]!, put = 0;
    for (let b = BANDS - 1; b >= 1; b--) {
      const low = inFilterState[b - 1]! + keeps[b - 1]! * (rest - inFilterState[b - 1]!);
      inFilterState[b - 1] = low;
      put += inWeights[b]! * (rest - low);
      rest = low;
    }
    put += inWeights[0]! * rest;
    for (let i = 0; i < FDN_LINES; i++) {
      const rIdx = (wPos[i]! - delays[i]!) & LINE_MASK;
      const raw = bufs[i * MAX_LINE_LEN + rIdx]!;
      const sOff = i * 2;
      const zOff = i * 3;
      const lpLow = lState[sOff]! + aLow * (raw - lState[sOff]!);
      const lpHigh = lState[sOff + 1]! + aHigh * (raw - lState[sOff + 1]!);
      lState[sOff] = lpLow;
      lState[sOff + 1] = lpHigh;
      const lowBand = lpLow;
      const midBand = lpHigh - lpLow;
      const highBand = raw - lpHigh;
      read[i] = zGain[zOff]! * lowBand + zGain[zOff + 1]! * midBand + zGain[zOff + 2]! * highBand;
    }

    // source: fast 8-point Walsh-Hadamard orthogonal matrix, 1 / sqrt(8)
    const a0 = read[0]! + read[1]!, a1 = read[0]! - read[1]!;
    const a2 = read[2]! + read[3]!, a3 = read[2]! - read[3]!;
    const a4 = read[4]! + read[5]!, a5 = read[4]! - read[5]!;
    const a6 = read[6]! + read[7]!, a7 = read[6]! - read[7]!;

    const b0 = a0 + a2, b1 = a1 + a3, b2 = a0 - a2, b3 = a1 - a3;
    const b4 = a4 + a6, b5 = a5 + a7, b6 = a4 - a6, b7 = a5 - a7;

    mix[0] = (b0 + b4) * INV_SQRT8;
    mix[1] = (b1 + b5) * INV_SQRT8;
    mix[2] = (b2 + b6) * INV_SQRT8;
    mix[3] = (b3 + b7) * INV_SQRT8;
    mix[4] = (b0 - b4) * INV_SQRT8;
    mix[5] = (b1 - b5) * INV_SQRT8;
    mix[6] = (b2 - b6) * INV_SQRT8;
    mix[7] = (b3 - b7) * INV_SQRT8;

    for (let i = 0; i < FDN_LINES; i++) {
      const wp = wPos[i]!;
      bufs[i * MAX_LINE_LEN + wp] = put + mix[i]!;
      wPos[i] = (wp + 1) & LINE_MASK;
    }

    const diffL = (read[0]! - read[2]! + read[4]! - read[6]!) * 0.5;
    const diffR = (read[1]! - read[3]! + read[5]! - read[7]!) * 0.5;
    const monoLate = (diffL + diffR) * 0.7071067811865476;
    const left = diffuse * diffL + aimed * monoLate * fdn.dirGainLeft * Math.SQRT2;
    const right = diffuse * diffR + aimed * monoLate * fdn.dirGainRight * Math.SQRT2;
    const both = (left + right) * Math.SQRT1_2;
    outLeft[n] = outLeft[n]! + (mono ? both : left);
    outRight[n] = outRight[n]! + (mono ? both : right);
  }
}

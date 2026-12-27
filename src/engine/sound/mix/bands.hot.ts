import { BAND_HZ } from '../room/faces';

export const BANDS = 8;
const SPLITS = BANDS - 1, ROUNDS = 3, HIGHEST = 0.46;
export interface Splitter { readonly keeps: Float64Array; readonly re: Float64Array; readonly im: Float64Array; readonly inverse: Float64Array; readonly wanted: Float64Array; readonly found: Float64Array }

export function makeSplitter(sampleRateHz: number): Splitter {
  const keeps = new Float64Array(SPLITS), re = new Float64Array(BANDS * BANDS), im = new Float64Array(BANDS * BANDS), rows = new Float64Array(2 * BANDS * BANDS);
  // source: ISO 266 octaves, parted at the root of the product of two neighbours; one-pole low pass a = 1 - exp(-2 pi f / fs).
  for (let s = 0; s < SPLITS; s++) keeps[s] = 1 - Math.exp(-2 * Math.PI * Math.min(HIGHEST * sampleRateHz, Math.sqrt(BAND_HZ[s]! * BAND_HZ[s + 1]!)) / sampleRateHz);
  for (let k = 0; k < BANDS; k++) {
    const w = 2 * Math.PI * Math.min(HIGHEST * sampleRateHz, BAND_HZ[k]!) / sampleRateHz;
    let leftRe = 1, leftIm = 0;
    for (let s = SPLITS - 1; s >= 0; s--) {
      const a = keeps[s]!, downRe = 1 - (1 - a) * Math.cos(w), downIm = (1 - a) * Math.sin(w), size = downRe * downRe + downIm * downIm;
      const lowRe = a * downRe / size, lowIm = -a * downIm / size, nextRe = leftRe * lowRe - leftIm * lowIm, nextIm = leftRe * lowIm + leftIm * lowRe;
      re[k * BANDS + s + 1] = leftRe - nextRe;
      im[k * BANDS + s + 1] = leftIm - nextIm;
      leftRe = nextRe;
      leftIm = nextIm;
    }
    re[k * BANDS] = leftRe;
    im[k * BANDS] = leftIm;
    for (let b = 0; b < BANDS; b++) rows[k * 2 * BANDS + b] = re[k * BANDS + b]!;
    rows[k * 2 * BANDS + BANDS + k] = 1;
  }
  for (let i = 0; i < BANDS; i++) {
    const lead = rows[i * 2 * BANDS + i]!;
    for (let j = 0; j < 2 * BANDS; j++) rows[i * 2 * BANDS + j]! /= lead;
    for (let r = 0; r < BANDS; r++) {
      const much = r === i ? 0 : rows[r * 2 * BANDS + i]!;
      for (let j = 0; j < 2 * BANDS; j++) rows[r * 2 * BANDS + j]! -= much * rows[i * 2 * BANDS + j]!;
    }
  }
  const inverse = new Float64Array(BANDS * BANDS);
  for (let i = 0; i < BANDS; i++) for (let j = 0; j < BANDS; j++) inverse[i * BANDS + j] = rows[i * 2 * BANDS + BANDS + j]!;
  return { keeps, re, im, inverse, wanted: new Float64Array(BANDS), found: new Float64Array(BANDS) };
}

function solve({ inverse, found }: Splitter, target: Float64Array): void {
  for (let i = 0; i < BANDS; i++) {
    let sum = 0;
    for (let j = 0; j < BANDS; j++) sum += inverse[i * BANDS + j]! * target[j]!;
    found[i] = sum;
  }
}

export function weightsInto(split: Splitter, target: Float64Array, out: Float64Array, at: number): void {
  const { re, im, wanted, found } = split;
  solve(split, target);
  for (let round = 0; round < ROUNDS; round++) {
    for (let k = 0; k < BANDS; k++) {
      let sumRe = 0, sumIm = 0;
      for (let b = 0; b < BANDS; b++) { sumRe += re[k * BANDS + b]! * found[b]!; sumIm += im[k * BANDS + b]! * found[b]!; }
      const size = Math.sqrt(sumRe * sumRe + sumIm * sumIm);
      wanted[k] = size > 0 ? sumRe * target[k]! / size : target[k]!;
    }
    solve(split, wanted);
  }
  for (let b = 0; b < BANDS; b++) out[at + b] = found[b]!;
}

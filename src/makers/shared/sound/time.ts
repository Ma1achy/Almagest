import { pcg4d, u32ToUnit } from '../../../core/random/rng';
import { seed32, streamId } from '../../../core/stream';
import { SECOND, words, type Moment } from '../../../universe/time/clock';

export const SAMPLE_RATE_HZ = 48000;
export const TWO_PI = 2 * Math.PI;

export function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a < 0n && q * b !== a ? q - 1n : q;
}

const nearest = (a: bigint, b: bigint): bigint => floorDiv(2n * a + b, 2n * b);
export const sampleAt = (t: Moment, sampleRateHz: number): bigint => nearest(t * BigInt(sampleRateHz), SECOND);
export const momentOf = (sample: bigint, sampleRateHz: number): Moment => nearest(sample * SECOND, BigInt(sampleRateHz));
export const samplesIn = (lengthS: number, sampleRateHz: number): bigint => BigInt(Math.max(1, Math.round(lengthS * sampleRateHz)));

export type Four = [number, number, number, number];
export function drawFour(seed: number, streamName: string, index: bigint, draw = 0): Four {
  const [low, high] = words(index), q = pcg4d((seed32(seed) ^ Math.imul(high, 0x9e3779b1)) >>> 0, streamId(streamName), low >>> 0, draw >>> 0);
  return [u32ToUnit(q[0]), u32ToUnit(q[1]), u32ToUnit(q[2]), u32ToUnit(q[3])];
}

const PHASE_BLOCK = 1048576n;
export function cyclesAt(freqHz: number, sampleRateHz: number, offset: number): (sample: bigint) => number {
  const perBlock = Number(PHASE_BLOCK) * freqHz / sampleRateHz, step = perBlock - Math.floor(perBlock), stepOf24Bits = 16777216 * step % 1;
  let block: bigint | undefined, start = 0;
  return sample => {
    const q = floorDiv(sample, PHASE_BLOCK);
    if (q !== block) {
      block = q;
      start = Number(BigInt.asUintN(24, q >> 24n)) * stepOf24Bits + Number(BigInt.asUintN(24, q)) * step + offset;
      start -= Math.floor(start);
    }
    const cycles = start + Number(sample - q * PHASE_BLOCK) * freqHz / sampleRateHz;
    return cycles - Math.floor(cycles);
  };
}

export function wandering(seed: number, streamName: string, cellS: number, sampleRateHz: number): (sample: bigint) => number {
  const cell = samplesIn(cellS, sampleRateHz), length = Number(cell);
  let at: bigint | undefined, from = 0, to = 0;
  return sample => {
    const c = floorDiv(sample, cell);
    if (c !== at) { at = c; from = 2 * drawFour(seed, streamName, c)[0] - 1; to = 2 * drawFour(seed, streamName, c + 1n)[0] - 1; }
    const f = Number(sample - c * cell) / length;
    return from + (to - from) * f * f * (3 - 2 * f);
  };
}
// source: mean over time of the square of the smoothstep between two even draws from -1 to 1: 26 / 105.
export const WANDER_SQUARE = 26 / 105;

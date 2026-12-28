export { smoothstep01 as smoothStep } from '../../../core/math/smooth';
import { log as lnExact } from '../../../core/math/det';

export { lnExact };
export { exp as expExact } from '../../../core/math/det';
export const sqrtExact = Math.sqrt;

// source: MurmurHash3-style 32-bit integer avalanche mixer from cloud/star-life num.ts.
export function wordHash(...words: number[]): number {
  let state = 0x9e3779b9;
  for (const word of words) {
    state = Math.imul(state ^ (word | 0), 0x85ebca6b);
    state ^= state >>> 13;
    state = Math.imul(state, 0xc2b2ae35);
    state ^= state >>> 16;
  }
  state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d);
  return (state ^ (state >>> 13)) >>> 0;
}

export const unitDraw = (...words: number[]): number => (wordHash(...words) + 0.5) / 4294967296;

export const exponentialWait = (mean: number, ...words: number[]): number => -mean * lnExact(unitDraw(...words));

export function boundedBell(...words: number[]): number {
  let sum = -6;
  for (let index = 0; index < 12; index++) sum += unitDraw(...words, 7000 + index);
  return sum;
}

export const clampRange = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));


export { PcgGenerator } from '../../../core/random/dice';

export function linearInterp(query: number, knotsX: Float64Array | Float32Array, knotsY: Float64Array | Float32Array): number {
  const count = knotsX.length;
  if (query > knotsX[count - 1]!) return knotsY[count - 1]!;
  if (query <= knotsX[0]!) return knotsY[0]!;
  let low = 0;
  let high = count - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (knotsX[mid]! <= query) low = mid;
    else high = mid;
  }
  if (query === knotsX[high]) return knotsY[high]!;
  const span = knotsX[high]! - knotsX[low]!;
  return knotsY[low]! + (knotsY[high]! - knotsY[low]!) / span * (query - knotsX[low]!);
}

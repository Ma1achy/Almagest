import type { Sheet } from './ground/relief';
import { CELLS, STORE, direction, nodeAt } from '../../../../core/math/geometry/cube';
import { add, len, scale } from '../../terrain/noise';

export const HALF = CELLS / 2 + 2, DIRECTIONS = 8;
export interface Page {
  stones?: { seed: number; roughM: number; wearShare: number; totalStoneCover: number };
  soilNames?: readonly string[];
  soils?: Uint8Array;
  height: Float32Array; share: Uint8Array; state: Uint8Array; cover: Uint8Array; horizon: Int8Array;
  midM: number; lowM: number; highM: number;
  steepest: number;
  names: [number, number, number, number, number]; rest: Float32Array;
}
export function packCover(page: Page, k: number, cover: readonly number[], share = 1) {
  cover.forEach((value, index) => { page.cover[4 * k + index] = Math.round(255 * Math.sqrt(value * share)); });
}

export function quantizeShares(shares: Float64Array | Float32Array, start: number, out: Uint8Array, at: number, count: number) {
  let total = 0, used = 0;
  for (let i = 0; i < count; i++) {
    total += shares[start + i]!;
    const end = Math.round(255 * Math.min(total, 1));
    out[at + i] = end - used;
    used = end;
  }
}

export function packShares(page: Page, shares: Float64Array, sum: Float64Array): void {
  const K = sum.length;
  const top = [...sum.keys()].sort((a, b) => sum[b]! - sum[a]! || a - b), left = top.slice(5), other = left.reduce((a, q) => a + sum[q]!, 0);
  page.names = top.slice(0, 5).sort((a, b) => a - b) as Page['names'];
  for (const q of left) page.rest[q] = other > 0 ? sum[q]! / other : 1 / left.length;
  const whole = new Uint8Array(K);
  for (let k = 0; k < STORE * STORE; k++) {
    quantizeShares(shares, k * K, whole, 0, K);
    page.names.forEach((q, c) => { if (c < 4) page.share[4 * k + c] = whole[q]!; else page.state[4 * k + 3] = whole[q]!; });
  }
}

export function bounds(radiusM: number, face: number, level: number, i: number, j: number, h: (x: number, y: number) => number): Pick<Page, 'midM' | 'lowM' | 'highM' | 'steepest'> {
  let lowM = Infinity, highM = -Infinity, steepest = 0;
  const at = (x: number, y: number) => direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
  for (let y = 0; y <= CELLS; y++) for (let x = 0; x <= CELLS; x++) {
    const z = h(x, y), p = at(x, y);
    lowM = Math.min(lowM, z); highM = Math.max(highM, z);
    let sum = 0;
    for (const [a, b] of [[x + 1, y], [x, y + 1]] as const) if (a <= CELLS && b <= CELLS) { const slope = Math.abs(h(a, b) - z) / (len(add(at(a, b), scale(p, -1))) * radiusM); sum += slope * slope; }
    steepest = Math.max(steepest, Math.sqrt(2 * sum));
  }
  return { midM: Math.fround((lowM + highM) / 2), lowM, highM, steepest };
}


export function packHeight(s: Sheet, radiusM: number, face: number, level: number, i: number, j: number, materials: number): Page {
  const n = STORE * STORE;
  const read = (x: number, y: number) => s.h[(y + 2) * s.nx + x + 2]!;
  const range = bounds(radiusM, face, level, i, j, read);
  const height = new Float32Array(2 * n);
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) {
    height[2 * (y * STORE + x)] = read(x - 1, y - 1) - range.midM;
  }
  return {
    ...range, height, share: new Uint8Array(4 * n), state: new Uint8Array(4 * n), cover: new Uint8Array(4 * n),
    horizon: new Int8Array(HALF * HALF * DIRECTIONS), names: [0, 1, 2, 3, 4], rest: new Float32Array(materials),
  };
}

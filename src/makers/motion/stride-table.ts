import { clamp, mix, vLen } from './det';
import { gaitForSpeed } from './gait';
import type { CompiledBody } from './record';

export interface StrideTable {
  strides: Float64Array;
  travelledM: Float64Array;
}

export const footSpeedMps = (body: CompiledBody, speedMps: number, yawRateRadPerS: number): number =>
  vLen([speedMps, 0.8 * yawRateRadPerS * Math.max(0.1, body.trunkHalfLengthM, body.trunkHalfWidthM), 0]);

export function strideTable(
  body: CompiledBody,
  gravityMps2: number,
  speedsMps: Float64Array,
  yawRatesRadPerS: Float64Array,
  stepS: number,
): StrideTable {
  const count = speedsMps.length - 1;
  const strides = new Float64Array(count + 1);
  const travelledM = new Float64Array(count + 1);
  for (let k = 0; k < count; k++) {
    const speed = 0.5 * (speedsMps[k]! + speedsMps[k + 1]!);
    const turning = 0.5 * (yawRatesRadPerS[k]! + yawRatesRadPerS[k + 1]!);
    const atFeet = footSpeedMps(body, speed, turning);
    strides[k + 1] = strides[k]! + (atFeet * stepS) / gaitForSpeed(body, atFeet, gravityMps2).strideM;
    travelledM[k + 1] = travelledM[k]! + speed * stepS;
  }
  return { strides, travelledM };
}

export function tableAt(table: Float64Array, share: number): number {
  const at = clamp(share, 0, 1) * (table.length - 1);
  const k = Math.min(table.length - 2, Math.floor(at));
  return mix(table[k]!, table[k + 1]!, at - k);
}

export function shareAtStrides(strides: Float64Array, wanted: number): number {
  let lo = 0, hi = strides.length - 1;
  const count = hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (strides[mid]! <= wanted) lo = mid; else hi = mid;
  }
  const span = strides[hi]! - strides[lo]!;
  return (lo + (span > 0 ? clamp((wanted - strides[lo]!) / span, 0, 1) : 0)) / count;
}

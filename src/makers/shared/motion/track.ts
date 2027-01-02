import type { Moment } from '../../../universe/time/clock';
import { clamp, mix, vLen, wrapRad } from './det';
import { shareAtStrides, strideTable, tableAt, type StrideTable } from './stride-table';
import type { CompiledBody } from './record';

export interface TrackWay {
  readonly kind: 'track';
  readonly originMoment: Moment;
  readonly stepS: number;
  readonly blockSteps: number;
  readonly firstBlock: number;
  readonly phase0: number;
  readonly xM: readonly number[];
  readonly yM: readonly number[];
  readonly yawRad: readonly number[];
  readonly grazeShare: readonly number[];
}
export interface TrackTable extends StrideTable {
  readonly speeds: Float64Array;
  readonly yawRates: Float64Array;
  readonly accels: Float64Array;
}

const slopeOf = (values: ArrayLike<number>, stepS: number, turning = false) => Float64Array.from(values, (_, i) => {
  const a = Math.max(0, i - 1), b = Math.min(values.length - 1, i + 1), by = values[b]! - values[a]!;
  return b > a ? (turning ? wrapRad(by) : by) / ((b - a) * stepS) : 0;
});

export function trackTableOf(way: TrackWay, body: CompiledBody, gravityMps2: number): TrackTable {
  const { xM, yM, yawRad, stepS, blockSteps } = way, vx = slopeOf(xM, stepS), vy = slopeOf(yM, stepS);
  const speeds = vx.map((v, i) => vLen([v, vy[i]!, 0])), yawRates = slopeOf(yawRad, stepS, true);
  const { strides, travelledM } = strideTable(body, gravityMps2, speeds, yawRates, stepS), raw = strides.slice();
  let before = 0;
  for (let from = 0; from + blockSteps < raw.length; from += blockSteps) {
    const gone = raw[from + blockSteps]! - raw[from]!, whole = Math.round(gone);
    for (let i = 1; i <= blockSteps; i++) strides[from + i] = before + (gone > 0 ? (raw[from + i]! - raw[from]!) * whole / gone : 0);
    before += whole;
  }
  return { strides, travelledM, speeds, yawRates, accels: slopeOf(speeds, stepS) };
}

const STEPS_A_BLOCK = 8192n;
function numbered(way: TrackWay, table: TrackTable, strides: number): bigint {
  const blocks = Math.floor((table.strides.length - 1) / way.blockSteps);
  let block = 0;
  while (block + 1 < blocks && table.strides[(block + 1) * way.blockSteps]! <= strides + 1e-9) block++;
  return BigInt(way.firstBlock + block) * STEPS_A_BLOCK + BigInt(Math.floor(strides - table.strides[block * way.blockSteps]! + 1e-9));
}

export function trackAt(way: TrackWay, table: TrackTable, share: number) {
  const last = way.xM.length - 1, at = clamp(share, 0, 1) * last, k = Math.min(last - 1, Math.floor(at)), f = at - k;
  const f2 = f * f, f3 = f2 * f;
  const through = (p: readonly number[]) => {
    const a = p[k]!, b = p[k + 1]!, m0 = (b - (p[k - 1] ?? a)) / (k > 0 ? 2 : 1), m1 = ((p[k + 2] ?? b) - a) / (k + 2 <= last ? 2 : 1);
    return (2 * f3 - 3 * f2 + 1) * a + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * b + (f3 - f2) * m1;
  };
  const strides = tableAt(table.strides, share) + way.phase0, whole = Math.floor(strides);
  return {
    posM: [through(way.xM), through(way.yM)] as [number, number],
    yawRad: wrapRad(way.yawRad[k]! + f * wrapRad(way.yawRad[k + 1]! - way.yawRad[k]!)),
    yawRateRadPerS: tableAt(table.yawRates, share), speedMps: tableAt(table.speeds, share), accelMps2: tableAt(table.accels, share),
    stride: { stepBase: numbered(way, table, whole), phase: strides - whole },
    travelled: { laps: 0n, lapM: 0, alongM: tableAt(table.travelledM, share) },
    grazeShare: mix(way.grazeShare[k]!, way.grazeShare[k + 1]!, f),
  };
}

export function trackShareAtStride(way: TrackWay, table: TrackTable, stepNumber: bigint, strideShare: number): number {
  const nearest = (stepNumber + STEPS_A_BLOCK / 2n) >> 13n, block = Number(nearest) - way.firstBlock, into = Number(stepNumber - nearest * STEPS_A_BLOCK);
  const blocks = Math.floor((table.strides.length - 1) / way.blockSteps);
  const from = table.strides[clamp(block, 0, blocks) * way.blockSteps]!;
  return shareAtStrides(table.strides, from + into + strideShare - way.phase0);
}


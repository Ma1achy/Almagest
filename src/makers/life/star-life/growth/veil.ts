import { phase, rate, type Moment, type Rate } from '../../../../universe/time/clock';
import { atOnce } from '../../../cosmos/galaxy/slices';
import { PcgGenerator } from '../random';
import { KEPT, POINTS, WAY, type Strand } from './strand';
import type { Vec3 } from './surface-noise';

// source: cloud/star-life veil.ts close-range stream ribbon geometry (folds, sways, gusts, streaks, blazes).
export const VEIL = {
  wide: 3.4,
  fold: 0.8,
  sway: 1,
  gust: 0.33,
  streak: 0.28,
  own: 0.7,
  level: 0.7,
  thin: 0.07,
  speed: 5,
  blaze: 5,
} as const;

const FOLDS = [
  [0.95, 1.3, 17],
  [0.75, 2.6, 9],
  [0.5, 5.2, 5.2],
  [0.28, 10, 2.9],
  [0.14, 19, 1.7],
] as const;

const SWAYS = [
  [0.55, 26],
  [0.30, 11],
  [0.13, 5],
] as const;

const STREAKS = 14;
const GUSTS = 9;
const BLAZES = 2;
const FULL_TURN = 6.283;

export const CLOTH = {
  sways: 3,
  folds: 3 + 6,
  streaks: 3 + 6 + 10,
  gusts: 3 + 6 + 10 + 2 * STREAKS,
  blazes: 3 + 6 + 10 + 2 * STREAKS + GUSTS,
  rows: 3 + 6 + 10 + 2 * STREAKS + GUSTS + BLAZES,
} as const;

export interface Cloths {
  readonly paths: Float32Array<ArrayBuffer>;
  readonly rows: Float32Array<ArrayBuffer>;
  readonly middle: Float32Array<ArrayBuffer>;
}

export const makeCloths = (waySets: readonly (readonly Strand[])[]): Cloths => atOnce(makeClothsSteps(waySets));

export function* makeClothsSteps(waySets: readonly (readonly Strand[])[]): Generator<void, Cloths> {
  const paths: number[] = [];
  const rows: number[] = [];
  let clothIndex = 0;
  for (let isInbound = 0; isInbound < waySets.length; isInbound++) {
    const set = waySets[isInbound]!;
    const tuftCount = Math.max(...set.map(strand => strand.own)) + 1;
    const startOffset = rows.length;
    let totalShare = 0;
    let totalWeight = 0;
    for (let tuft = 0; tuft < tuftCount; tuft++) {
      yield;
      const members = set.filter(strand => strand.own === tuft);
      if (!members.length) continue;
      for (let ptIdx = 0; ptIdx < POINTS; ptIdx++) {
        const meanPos = [0, 1, 2].map(
          axis => members.reduce((acc, strand) => acc + strand.W[ptIdx * KEPT]![axis]!, 0) / members.length,
        ) as Vec3;
        const spread = Math.sqrt(
          members.reduce(
            (acc, strand) => acc + strand.W[ptIdx * KEPT]!.reduce((sq, coord, axis) => sq + (coord - meanPos[axis]!) ** 2, 0),
            0,
          ) / members.length,
        );
        paths.push(...meanPos, spread);
      }
      const gen = new PcgGenerator([7, 10 * clothIndex++]);
      const uniform = (low: number, high: number): number => low + (high - low) * gen.random();
      const tuftShare = members.reduce((acc, strand) => acc + strand.share, 0);
      const width = VEIL.wide * uniform(0.6, 1.5);
      const sways = SWAYS.flatMap(([amp, waveLen]) =>
        [0, 1].flatMap(axis => {
          const waveNum = FULL_TURN / waveLen * uniform(0.8, 1.25);
          return [VEIL.sway * amp, waveNum, uniform(0, 6.28), axis];
        }),
      );
      const firstTurn = uniform(0, 6.28);
      const slowAmp = 0.6 * gen.gauss();
      const slowPhase = uniform(0, 6.28);
      const folds = FOLDS.flatMap(([amp, acrossModes, alongLen]) =>
        [-1, 1].flatMap(sign => {
          const across = acrossModes * Math.PI * uniform(0.7, 1.3) * sign;
          const along = FULL_TURN / alongLen * uniform(0.7, 1.3) / 2;
          return [VEIL.fold * amp * 0.75, across, along, uniform(0, 6.28)];
        }),
      );
      const streaks = Array.from({ length: STREAKS }, (_, idx) => {
        const mode = idx + 1;
        const amp = gen.gauss() / mode ** 0.55;
        const phase0 = uniform(0, 6.28);
        const len = uniform(6, 30);
        return [VEIL.streak * amp, mode * 2.6, phase0, 1 / len, uniform(0, 6.28), 0, 0, 0];
      }).flat();
      const gusts = Array.from({ length: GUSTS }, () => {
        const len = uniform(4, 16);
        const amp = gen.gauss();
        const tilt = uniform(-2.2, 2.2);
        return [VEIL.gust * amp, FULL_TURN / len, tilt, uniform(0, 6.28)];
      }).flat();
      const blazes = Array.from({ length: BLAZES }, () => {
        const len = uniform(28, 60);
        const side = uniform(-0.55, 0.55);
        const bend = uniform(0, 6.28);
        return [side, FULL_TURN / len, bend, uniform(0, 6.28)];
      }).flat();
      const weight = tuftShare ** VEIL.level * Math.exp(VEIL.own * gen.gauss());
      totalShare += tuftShare;
      totalWeight += weight;
      rows.push(
        weight,
        width,
        firstTurn,
        isInbound ? 0 : 1,
        ...members[0]!.phase,
        0.5 + 0.022 * gen.gauss(),
        slowAmp,
        slowPhase,
        0,
        0,
        ...sways,
        ...folds,
        ...streaks,
        ...gusts,
        ...blazes,
      );
    }
    for (let offset = startOffset; offset < rows.length; offset += 4 * CLOTH.rows) {
      rows[offset]! *= totalShare / totalWeight;
    }
  }

  const outbound = waySets[0]!;
  const middle = new Float32Array(3 * POINTS);
  for (let ptIdx = 0; ptIdx < POINTS; ptIdx++) {
    if ((ptIdx & 15) === 0) yield;
    for (let axis = 0; axis < 3; axis++) {
      const sorted = outbound.map(strand => strand.W[ptIdx * KEPT]![axis]!).sort((left, right) => left - right);
      middle[3 * ptIdx + axis] = 0.5 * (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!);
    }
  }
  return { paths: Float32Array.from(paths), rows: Float32Array.from(rows), middle };
}

export class Waves {
  private readonly oscillators: { readonly slot: number; readonly period: Rate; readonly initialPhase: number }[] = [];
  private readonly current: Float32Array<ArrayBuffer>;

  constructor(rows: Float32Array) {
    this.current = Float32Array.from(rows);
    for (let base = 0; base < rows.length; base += 4 * CLOTH.rows) {
      const addWave = (rowIdx: number, freqCol: number): void => {
        const phaseSlot = base + 4 * rowIdx + (freqCol === 1 ? 2 : 3);
        const periodS = 2 * Math.PI / rows[base + 4 * rowIdx + freqCol]! / VEIL.speed * 3600;
        this.oscillators.push({ slot: phaseSlot, period: rate(periodS), initialPhase: rows[phaseSlot]! });
      };
      for (let i = 0; i < 6; i++) addWave(CLOTH.sways + i, 1);
      for (let i = 0; i < 10; i++) addWave(CLOTH.folds + i, 2);
      for (let i = 0; i < GUSTS + BLAZES; i++) {
        const rowOffset = base + 4 * (CLOTH.gusts + i);
        const periodS = 2 * Math.PI / rows[rowOffset + 1]! / VEIL.speed * 3600;
        this.oscillators.push({ slot: rowOffset + 3, period: rate(periodS), initialPhase: rows[rowOffset + 3]! });
      }
    }
  }

  at(elapsed: Moment): Float32Array<ArrayBuffer> {
    for (const osc of this.oscillators) {
      this.current[osc.slot] = (osc.initialPhase - 2 * Math.PI * phase(elapsed, osc.period)) % (2 * Math.PI);
    }
    return this.current;
  }
}

export const NET = { rows: 320, cols: 64 } as const;

export function rowsFor(
  middle: Float32Array,
  eyeRadii: readonly number[],
  rowCount: number = NET.rows,
): {
  readonly at: Float32Array<ArrayBuffer>;
  readonly near: number;
  readonly f: number;
  readonly flow: Vec3;
} {
  const subdivisions = 8;
  const cumulative: number[] = [0];
  const waySamples: number[] = [];
  let nearestRadii = Infinity;
  let nearestSample = 0;
  for (let i = 0; i < (POINTS - 1) * subdivisions + 1; i++) {
    const seg = Math.min(Math.floor(i / subdivisions), POINTS - 2);
    const frac = i / subdivisions - seg;
    const dist = Math.hypot(
      ...[0, 1, 2].map(axis => middle[3 * seg + axis]! + (middle[3 * seg + 3 + axis]! - middle[3 * seg + axis]!) * frac - eyeRadii[axis]!),
    );
    const wayFrac = WAY[seg * KEPT]! + (WAY[(seg + 1) * KEPT]! - WAY[seg * KEPT]!) * frac;
    waySamples.push(wayFrac);
    if (dist < nearestRadii) {
      nearestRadii = dist;
      nearestSample = i;
    }
    if (i) cumulative.push(cumulative[i - 1]! + (wayFrac - waySamples[i - 1]!) / (dist + 1.2));
  }
  const at = new Float32Array(rowCount);
  const totalWeight = cumulative[cumulative.length - 1]!;
  for (let i = 0, seg = 0; i < rowCount; i++) {
    const target = totalWeight * i / (rowCount - 1);
    while (seg + 2 < cumulative.length && cumulative[seg + 1]! < target) seg++;
    const stepFrac = Math.min(1, (target - cumulative[seg]!) / Math.max(cumulative[seg + 1]! - cumulative[seg]!, 1e-12));
    at[i] = waySamples[seg]! + (waySamples[seg + 1]! - waySamples[seg]!) * stepFrac;
  }
  const nearSeg = Math.min(Math.floor(nearestSample / subdivisions), POINTS - 2);
  const delta = [0, 1, 2].map(axis => middle[3 * nearSeg + 3 + axis]! - middle[3 * nearSeg + axis]!);
  const deltaLen = Math.hypot(...delta) || 1;
  return {
    at,
    near: nearestRadii,
    f: waySamples[nearestSample]!,
    flow: [delta[0]! / deltaLen, delta[1]! / deltaLen, delta[2]! / deltaLen],
  };
}

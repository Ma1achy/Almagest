import type { ParticleSourceRecord } from '../../../makers/shared/particles/types';
import { meanParticleCoverM2, meanParticleMassKg } from '../../../makers/shared/particles/settled';
import { particleEvaluate } from './law.twin';
import { packSourceConfigInto, SOURCE_CFG_FLOATS, SOURCE_HEADER_WORDS } from './pack';
import { quantizeGridStepTicks } from '../../../makers/shared/particles/window';

export const GROUP_OF = 16;
const MOST_GATHERINGS = 6;
const SEEN_PX = 0.35;
const LEAST_STANDING = 8;

export interface ParticleGroup {
  readonly stride: number;
  readonly gathered: number;
}

export function groupFor(gatherings: number): ParticleGroup {
  const wanted = Math.min(MOST_GATHERINGS, Math.max(0, gatherings));
  const whole = Math.floor(wanted);
  return { stride: GROUP_OF ** whole, gathered: wanted - whole };
}

export function gatheringsAt(source: ParticleSourceRecord, distanceToCameraM: number, focalPx: number): number {
  const [least, most] = source.parts.body.diameterRangeM;
  const oneAcrossPx = (0.5 * (least + most) * focalPx) / Math.max(0.05, distanceToCameraM);
  return Math.max(0, (2 * Math.log(SEEN_PX / oneAcrossPx)) / Math.log(GROUP_OF));
}

export function gatheringsLeaving(living: number): number {
  return Math.max(0, Math.log(living / LEAST_STANDING) / Math.log(GROUP_OF));
}

export interface ParticleSum {
  readonly sourceAddress: string;
  readonly living: number;
  readonly massKg: number;
  readonly coverM2: number;
  readonly emissivePowerW: number;
  readonly lowM: readonly [number, number, number];
  readonly highM: readonly [number, number, number];
}

const SAMPLES = 2048;

export function particleSum(source: ParticleSourceRecord): ParticleSum {
  const { emission, body } = source.parts;
  const cfg = new Array<number>(SOURCE_CFG_FLOATS).fill(0), words = new Array<number>(SOURCE_HEADER_WORDS).fill(0);
  packSourceConfigInto(source, cfg, 0, words, 0);
  const longestS = emission.maxLifeS * (1 + emission.lifeJitter);
  const { stepS } = quantizeGridStepTicks(longestS, source.parts.forces.gridSteps);
  const low: [number, number, number] = [Infinity, Infinity, Infinity], high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let alive = 0, squareM2 = 0, cubeM3 = 0, powerW = 0;
  for (let k = 0; k < SAMPLES; k++) {
    const ageS = Math.fround(((k + 0.5) / SAMPLES) * longestS);
    const firstStepS = Math.fround(stepS * (((k * 37) % 64) + 1) / 64);
    const state = particleEvaluate(cfg, words, k, 0, ageS, k % 97, stepS, firstStepS, 0);
    if (state[0]! < 0.5) continue;
    alive++;
    const diameterM = state[9]!;
    squareM2 += diameterM * diameterM;
    cubeM3 += diameterM * diameterM * diameterM;
    powerW += state[11]!;
    for (let a = 0; a < 3; a++) {
      low[a] = Math.min(low[a]!, state[3 + a]!);
      high[a] = Math.max(high[a]!, state[3 + a]!);
    }
  }
  const perSample = (source.peakRatePerS * source.activeRateShare * longestS) / SAMPLES;
  const [least, most] = body.diameterRangeM;
  const meanSquareM2 = (least * least + least * most + most * most) / 3;
  const meanCubeM3 = ((least + most) * (least * least + most * most)) / 4;
  return {
    sourceAddress: source.address,
    living: alive * perSample,
    massKg: (cubeM3 / meanCubeM3) * meanParticleMassKg(source) * perSample,
    coverM2: (squareM2 / meanSquareM2) * meanParticleCoverM2(source) * perSample,
    emissivePowerW: powerW * perSample,
    lowM: low,
    highM: high,
  };
}

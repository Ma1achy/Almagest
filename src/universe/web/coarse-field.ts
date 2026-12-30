import * as det from '../../core/math/det';
import { BoundedMap } from '../../core/memory/cache';
import { defaultCosmology } from '../../core/physics/cosmology';
import { above, COARSEST, sample, spacing, window2, type Packed } from '../address/field';
import type { Vec3 } from '../interface';

export const COARSE_BLOCK_CELLS = 32;
export const COARSE_MAX_BAND = COARSEST - 2;
// source: halo bias near characteristic Milky Way mass 1e12 Msun (defaultCosmology().haloBias(1e12, 1))
const GALAXY_BIAS = 1.3;
const MAX_LOG_CONTRAST = 2.4;
const BLOCK_CACHE_LIMIT = 48;
const FIELD_CACHE_LIMIT = 4;

export interface CoarseWebSample {
  readonly delta: number;
  readonly pullMpc: Vec3;
  readonly displacedMpc: Vec3;
  readonly densityWeight: number;
}

const bandVariance = new Map<number, number>();
const fieldsBySeed = new BoundedMap<number, CoarseWebField>(FIELD_CACHE_LIMIT);

export function coarseBandSigma(band: number): number {
  const cached = bandVariance.get(band);
  if (cached !== undefined) return Math.sqrt(cached);
  const cosmos = defaultCosmology();
  const h = spacing(band);
  const kMax = Math.PI / (2 * h);
  const steps = 256;
  let variance = 0;
  for (let i = 0; i < steps; i++) {
    const f = (i + 0.5) / steps;
    const k = kMax * f * f;
    const dk = 2 * kMax * f / steps;
    let gain = 0;
    for (let b = 0; b <= band; b++) gain += window2(k, b);
    variance += cosmos.powerMpc3(k) * Math.min(1, gain) * k * k * dk / (2 * Math.PI * Math.PI);
  }
  bandVariance.set(band, variance);
  return Math.sqrt(variance);
}

export function coarseBandForLevel(level: number): number {
  return Math.max(1, Math.min(COARSE_MAX_BAND, level - 2));
}

export function coarseBandForScaleMpc(scaleMpc: number): number {
  const clamped = Math.max(spacing(COARSE_MAX_BAND), scaleMpc);
  const raw = Math.round(det.log2(spacing(0) / clamped));
  return Math.max(0, Math.min(COARSE_MAX_BAND, raw));
}

export class CoarseWebField {
  private readonly blocks = new BoundedMap<string, Packed>(BLOCK_CACHE_LIMIT);

  constructor(readonly seed: number) {}

  private blockAt(band: number, bx: number, by: number, bz: number): Packed {
    const key = `${band}/${bx}/${by}/${bz}`;
    return this.blocks.getOrMake(key, () => above(
      this.seed,
      band,
      [bx * COARSE_BLOCK_CELLS - 1, by * COARSE_BLOCK_CELLS - 1, bz * COARSE_BLOCK_CELLS - 1],
      COARSE_BLOCK_CELLS + 2,
    ));
  }

  sampleAt(qMpc: Vec3, band: number, growth = 1): CoarseWebSample {
    const clampedBand = Math.max(0, Math.min(COARSE_MAX_BAND, Math.floor(band)));
    const h = spacing(clampedBand);
    const gx = qMpc[0] / h;
    const gy = qMpc[1] / h;
    const gz = qMpc[2] / h;
    const bx = Math.floor(gx / COARSE_BLOCK_CELLS);
    const by = Math.floor(gy / COARSE_BLOCK_CELLS);
    const bz = Math.floor(gz / COARSE_BLOCK_CELLS);
    const field = this.blockAt(clampedBand, bx, by, bz);
    const delta = sample(field, 0, gx, gy, gz) * growth;
    const pullX = sample(field, 1, gx, gy, gz) * growth;
    const pullY = sample(field, 2, gx, gy, gz) * growth;
    const pullZ = sample(field, 3, gx, gy, gz) * growth;
    const sigma = coarseBandSigma(clampedBand) * growth;
    const logWeight = Math.max(-MAX_LOG_CONTRAST, Math.min(MAX_LOG_CONTRAST, GALAXY_BIAS * delta))
      - 0.5 * GALAXY_BIAS * GALAXY_BIAS * sigma * sigma;
    return {
      delta,
      pullMpc: [pullX, pullY, pullZ],
      displacedMpc: [qMpc[0] + pullX, qMpc[1] + pullY, qMpc[2] + pullZ],
      densityWeight: det.exp(logWeight),
    };
  }

  sampleScale(qMpc: Vec3, scaleMpc: number, growth = 1): CoarseWebSample {
    return this.sampleAt(qMpc, coarseBandForScaleMpc(scaleMpc), growth);
  }
}

export function coarseWebField(seed: number): CoarseWebField {
  return fieldsBySeed.getOrMake(seed, () => new CoarseWebField(seed));
}

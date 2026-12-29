import { each } from '../../../core/math/geometry/components';
import { normalCdf } from '../../../core/math/integration/erf';
import { smoothstep01 } from '../../../core/math/smooth';
import { scale, type Vector3 } from '../../../core/math/vec';
import { byName } from '../../../core/random/chain';
import type { WaterReading } from '../../land/waters/face';
import { oneNoise } from '../../../universe/noise';

export const weatherSurfaceM = (water: WaterReading) => water.surfacePresent ? water.surfaceLevelM : water.bedHeightM;

export function standingWater(water: WaterReading) {
  return { poolDepthM: water.bodyKind === 'pool' ? water.depthM : 0, floodOffsetM: water.level.floodOffsetM };
}

export interface Footprint {
  readonly seed: number;
  readonly surfaceM: Vector3;
  readonly cellM: number;
}

// source: a weighted sum of independent standard normals has variance equal to the sum of squared weights.
function patch(pointM: Vector3, band: number, seed: number) {
  const point = scale(pointM, 2 ** -band);
  const base = each(i => Math.floor(point[i]!));
  const part = each(i => smoothstep01(0, 1, point[i]! - base[i]!));
  let sum = 0, variance = 0;
  for (let corner = 0; corner < 8; corner++) {
    const x = corner & 1, y = (corner >> 1) & 1, z = corner >> 2;
    const weight = (x ? part[0] : 1 - part[0]) * (y ? part[1] : 1 - part[1]) * (z ? part[2] : 1 - part[2]);
    sum += weight * oneNoise(base[0] + x, base[1] + y, base[2] + z, band, seed);
    variance += weight * weight;
  }
  return sum / Math.sqrt(variance);
}

export function cloudShare({ surfaceM, cellM, seed }: Footprint, cause: string, widthM: number, cover: number) {
  if (cover <= 0 || cover >= 1 || cellM >= widthM) return cover;
  const key = byName(seed, 'part', cause), level = Math.log2(widthM), band = Math.floor(level);
  const upper = level - band, lower = 1 - upper;
  const value = lower * patch(surfaceM, band, key) + upper * patch(surfaceM, band + 1, key);
  const rank = normalCdf(value / Math.hypot(lower, upper));
  const footprint = 2 * cellM / widthM;
  // source: overlap of a uniform rank interval with the covered fraction, reflected at both ends to preserve its mean.
  const low = rank - footprint / 2, high = rank + footprint / 2;
  const overlap = (a: number, b: number) => Math.max(0, Math.min(b, high) - Math.max(a, low));
  const resolved = (overlap(-cover, cover) + overlap(2 - cover, 2 + cover)) / footprint;
  return Math.max(0, Math.min(1, resolved));
}

// source: weather/sky/precip.ts, fraction of a convective shower cell occupied by its rain shaft.
export const showerCover = 0.04;
export const towerShare = (place: Footprint, coreHalfWidthM: number) =>
  cloudShare(place, 'storm', 2 * coreHalfWidthM, showerCover);

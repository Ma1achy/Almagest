import { scale, type Vector3 } from '../../../../core/math/vec';

// source: Beer–Lambert law for parallel beams. Factor out the smallest depth before averaging to preserve opaque paths.
export function meanVoxel(depths: number[], light: Vector3, lengthM: number) {
  const least = Math.min(...depths);
  const delta = depths.reduce((sum, depth) => sum + Math.expm1(least - depth), 0) / depths.length;
  const depth = least - Math.log1p(delta);
  const perM = depth / lengthM;
  const absorbed = -Math.expm1(-depth);
  return { source: absorbed > 0 ? scale(light, perM / (depths.length * absorbed)) : light, perM };
}

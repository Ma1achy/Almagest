import { rowsFor } from '../../../makers/life/star-life/growth/veil';
import type { ArcMade } from '../../../makers/life/star-life/flight/arc';
import { KEPT, POINTS, WAY } from '../../../makers/life/star-life/growth/strand';
import type { Vec3 } from '../../../makers/life/star-life/growth/surface-noise';

export const unit3 = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add3 = (a: Vec3, b: Vec3, scale = 1): Vec3 => [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
const from = (x: number, a: Vec3, y: number, b: Vec3, z: number, c: Vec3): Vec3 => add3(add3(add3([0, 0, 0], a, x), b, y), c, z);

function pointOnMiddle(middle: Float32Array, targetWayFrac: number): { readonly point: Vec3; readonly tangent: Vec3 } {
  let idx = 1;
  while (idx < POINTS - 2 && WAY[idx * KEPT]! < targetWayFrac) idx++;
  const p: Vec3 = [middle[3 * idx]!, middle[3 * idx + 1]!, middle[3 * idx + 2]!];
  const prev: Vec3 = [middle[3 * (idx - 1)]!, middle[3 * (idx - 1) + 1]!, middle[3 * (idx - 1) + 2]!];
  const next: Vec3 = [middle[3 * (idx + 1)]!, middle[3 * (idx + 1) + 1]!, middle[3 * (idx + 1) + 2]!];
  return {
    point: p,
    tangent: unit3([next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]]),
  };
}

function solvePullbackEye(middle: Float32Array, anchor: Vec3, pullDir: Vec3, targetNearRadii: number): Vec3 {
  let lo = 0;
  let hi = targetNearRadii * 1.6 + 20;
  for (let it = 0; it < 36; it++) {
    const mid = 0.5 * (lo + hi);
    const eye = add3(anchor, pullDir, mid);
    const near = rowsFor(middle, eye).near;
    if (near < targetNearRadii) lo = mid;
    else hi = mid;
  }
  return add3(anchor, pullDir, 0.5 * (lo + hi));
}

export interface PetrovaEyeAt { readonly eyeRadii: Vec3; readonly fwd: Vec3; readonly up: Vec3; readonly fovYDeg: number }
const SEAMS = [13, 25, 40, 60, 80, 110, 160] as const;
export type PetrovaEyeName = 'whole-line' | `seam-${typeof SEAMS[number]}` | 'veils-side' | 'veils-above' | 'veils-inside' | 'sparks-inside';

// source: cloud/star-life proof views, in radii of the star
export function petrovaEyes({ at, middle }: Pick<ArcMade, 'at' | 'middle'>): Readonly<Record<PetrovaEyeName, PetrovaEyeAt>> {
  const up: Vec3 = [0, 0, 1], apart = Math.hypot(...at), out = unit3(at), round = unit3(cross3(up, out));
  const whole: PetrovaEyeAt = {
    eyeRadii: from(.43 * apart, out, .053 * apart, round, .088 * apart, up), fwd: unit3(from(.984, out, -.092, round, -.152, up)), up,
    fovYDeg: 2 * Math.atan(Math.tan(22 * Math.PI / 180) * (676 / 1280)) * 180 / Math.PI,
  };
  const { point, tangent } = pointOnMiddle(middle, .34), side = unit3(cross3(tangent, up)), pull = unit3(add3(side, up, .175));
  const back = ([x, y, z]: Vec3): Vec3 => [-x, -y, -z];
  const beside = (radii: number): PetrovaEyeAt => ({ eyeRadii: solvePullbackEye(middle, point, pull, radii), fwd: back(pull), up, fovYDeg: 37.35 });
  const above = unit3(add3(up, side, .55)), inside = unit3(add3(side, up, -.65));
  const spark = pointOnMiddle(middle, .37), sparkSide = unit3(cross3(spark.tangent, up));
  return {
    'whole-line': whole,
    ...Object.fromEntries(SEAMS.map(radii => ['seam-' + radii, beside(radii)])) as Record<`seam-${typeof SEAMS[number]}`, PetrovaEyeAt>,
    'veils-side': beside(13.4),
    'veils-above': { eyeRadii: solvePullbackEye(middle, point, above, 13.4), fwd: back(above), up: tangent, fovYDeg: 29.4 },
    'veils-inside': { eyeRadii: solvePullbackEye(middle, point, inside, 3), fwd: unit3(from(1, tangent, .55, up, -.25, side)), up, fovYDeg: 46.7 },
    'sparks-inside': { eyeRadii: solvePullbackEye(middle, spark.point, unit3(add3(sparkSide, up, .25)), 1.25), fwd: unit3(from(1, spark.tangent, -.22, sparkSide, -.08, up)), up, fovYDeg: 43 },
  };
}

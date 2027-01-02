import { cos, sin } from '../../../math/det';
import { clamp, TAU, unit, type Vector3 } from '../../../math/vec';

// source: Henyey & Greenstein (1941) inverse CDF, expanded around g = 0 to avoid subtraction. Local frame from film/halation/mc.
export function turn(ray: Vector3, g: number, uniform: number, azimuth: number): Vector3 {
  const h = 2 * uniform - 1;
  const denominator = 1 + g * h;
  const cosine = clamp((2 * h + g * (3 + h * h + g * (2 * h + g * (h * h - 1))))
    / (2 * denominator * denominator), -1, 1);
  const sine = Math.sqrt(1 - cosine * cosine);
  const across = sine * cos(TAU * azimuth);
  const along = sine * sin(TAU * azimuth);
  const [x, y, z] = ray;
  const planar = Math.sqrt(x * x + y * y);
  const u = planar ? x / planar : 1;
  const v = planar ? y / planar : 0;
  const radial = planar * cosine + z * across;
  return unit([u * radial - v * along, v * radial + u * along, z * cosine - planar * across]);
}

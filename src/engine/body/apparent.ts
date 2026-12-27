import type { BodyFrame } from './body-frame';
import { gravityM } from '../../universe/systems/hole-disc';

export const LEAST_DISC_PX = 2;
export function pixelsOf(f: BodyFrame, row: number): number {
  const s = f.order[row]!, at = f.eyeKm[row]!, d = Math.hypot(...at), r = (s.hole ? s.hole.disc.outerRg * gravityM(s.hole.disc.massSun) : s.radiusM) / 1e3;
  if (r >= d) return f.height;
  const wide = Math.asin(r / d), off = Math.acos(Math.max(-1, Math.min(1, -at[2] / d)));
  return wide * f.focal > 1 && off < wide + Math.atan(Math.hypot(f.width, f.height) / 2 / f.focal) ? Math.min(wide * f.focal, f.height) : 0;
}
export function starsFrom(f: BodyFrame, usualM: number): number {
  return f.distanceM < usualM ? Math.min(usualM, 2 * (f.distanceM + f.extentM)) : usualM;
}

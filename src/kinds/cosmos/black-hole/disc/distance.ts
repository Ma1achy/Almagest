import type { Vector3 } from '../../../../core/physics/light/sunlight';

export const tableDistance = (r: number) => Math.exp(Math.round(Math.log(r) / .02) * .02);
export function turned(fwd: Vector3, eye: Vector3, k: number): Vector3 {
  const l = Math.hypot(...eye), to = eye.map(x => -x / l) as Vector3, c = fwd[0] * to[0] + fwd[1] * to[1] + fwd[2] * to[2], side = fwd.map((x, i) => x - c * to[i]!) as Vector3, s = Math.hypot(...side);
  if (s < 1e-9 || c <= 0) return fwd;
  const a = Math.atan2(s, c) / k;
  return to.map((x, i) => Math.cos(a) * x + Math.sin(a) * side[i]! / s) as Vector3;
}

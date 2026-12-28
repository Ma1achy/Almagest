import type { Vector3 } from '../../../engine/render/volume/tree/residency';

// source: [O III] 4959 comes with 5007 at 1/2.98; both, with everything else in the high-ion colour row, per H-alpha there.
export const O3_DOUBLET = 1 + 1 / 2.98;
export interface Look { eye: Vector3; ahead: Vector3; half: number }
export function shellPx(r: number, c: Vector3, { eye, ahead, half }: Look, pix: number) {
  const d = c.map((x, i) => x - eye[i]!) as Vector3, l = Math.hypot(...d), px = r / Math.max(pix * l, 1e-12);
  if (l <= r) return px;
  const off = Math.acos(Math.max(-1, Math.min(1, (d[0] * ahead[0] + d[1] * ahead[1] + d[2] * ahead[2]) / l))) - Math.asin(r / l) - half;
  const t = Math.max(0, Math.min(1, (off - 0.1) / 0.5));
  return px * (1 - t * t * (3 - 2 * t));
}
export const phase = (key: number): Vector3 => [0.6180339, 0.7548777, 0.5698403].map(x => 97 * ((key * x) % 1)) as Vector3;

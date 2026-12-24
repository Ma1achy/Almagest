/** Which pages of a ball's ground a picture reads (docs/planet-step1.md). The tree asks (volume/residency.ts); the shader reads by the same widths (body/land.wgsl). */
import { direction, texelM } from './cube';
import type { V3 } from '../light';

/** Where the ground is looked at from, on the ground's own axes: km and pixels. */
export interface GroundView { eye: V3; axes: readonly [right: V3, down: V3, back: V3]; focalPx: number; widthPx: number; heightPx: number }
/** Texels are half to one of these pixels wide on the finer of the two levels read, and twice that on the other. */
export const TEXEL_PX = 1.2;
/** Out of the picture, ground still casts shadows into it, and is there when the eye turns: that many times wider. */
const UNSEEN = 8, MARGIN = 1.15;

/** Ground of one page: its middle (unit vector), how far its corners are from that, and its lowest and highest ground over the radius, km. */
export interface Patch { mid: V3; reach: number; low: number; high: number }

/**
 * Whether texels `voxel` km wide are read on this ground. `texelPx`: TEXEL_PX, or more where that would not fit the store. `floor`: the lowest
 * ground of the ball over its radius, km: what lies behind the round of that is not seen.
 */
export function reads(v: GroundView, radius: number, floor: number, texelPx: number, g: Patch, voxel: number): boolean {
  const m = radius + (g.low + g.high) / 2, r = Math.hypot(g.reach, (g.high - g.low) / 2), to = g.mid.map((x, i) => x * m - v.eye[i]!) as V3, l = Math.hypot(...to), d = Math.hypot(...v.eye);
  const near = Math.max(l - r, 0), fine = (w: number) => voxel > 0.5 * w * near / v.focalPx;
  if (!fine(texelPx)) return false;
  if (l <= r) return true;
  const bottom = radius + floor, off = Math.acos(Math.min(1, Math.max(-1, dot(v.eye, g.mid) / d))) - g.reach / radius;
  if (off > Math.acos(Math.min(1, bottom / d)) + Math.acos(Math.min(1, bottom / (radius + g.high)))) return false;
  // Beside the picture: outside one of its four side planes by more than the radius.
  const ahead = -dot(to, v.axes[2]), beside = (across: number, half: number) => { const t = MARGIN * half / v.focalPx; return Math.abs(across) - t * ahead > r * Math.sqrt(1 + t * t); };
  return ahead < -r || beside(dot(to, v.axes[0]), v.widthPx / 2) || beside(dot(to, v.axes[1]), v.heightPx / 2) ? fine(UNSEEN * texelPx) : true;
}
/** Middle and reach of a page, without its heights. */
export function patchOf(radiusKm: number, face: number, level: number, i: number, j: number): Pick<Patch, 'mid' | 'reach'> {
  const at = (a: number, b: number) => direction(face, 2 * (i + a) / 2 ** level - 1, 2 * (j + b) / 2 ** level - 1), mid = at(0.5, 0.5);
  return { mid, reach: radiusKm * Math.max(...[at(0, 0), at(1, 0), at(0, 1), at(1, 1)].map(c => Math.hypot(...c.map((x, k) => x - mid[k]!)))) };
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The width in pixels that lets the pages fit: it widens when more are read than the store has, and comes back when there is room. */
export function fitted(texelPx: number, read: number, room: number): number {
  if (read > 0.95 * room) return texelPx * Math.min(Math.sqrt(read / (0.85 * room)), 1.5);
  return Math.max(TEXEL_PX, read < 0.7 * room ? texelPx * Math.max(Math.sqrt(Math.max(read, 1) / (0.8 * room)), 0.9) : texelPx);
}
export const texelKm = (radiusKm: number) => (level: number) => texelM(radiusKm, level);

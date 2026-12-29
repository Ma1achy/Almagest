/** Which pages of a ball's ground a picture reads (docs/planet-step1.md). The tree asks (volume/residency.ts); the shader reads by the same widths (body/land.wgsl). */
import { direction, texelM } from './cube';
import type { V3 } from '../light';

/** Where the ground is looked at from, on the ground's own axes: km and pixels. */
export interface GroundView { eye: V3; axes: readonly [right: V3, down: V3, back: V3]; focalPx: number; widthPx: number; heightPx: number }
/** Texels are half to one of these pixels wide on the finer of the two levels read, and twice that on the other. */
export const TEXEL_PX = 1.2;
/** Out of the picture, ground still casts shadows into it, and is there when the eye turns: texels as wide as this share of the way from the picture's edge, as the march to a sun's edge reads it. */
const UNSEEN = 0.075, MARGIN = 1.15;

/** Ground of one page: its middle (unit vector), how far its corners are from that, and its lowest and highest ground over the radius, km. */
export interface Patch { mid: V3; reach: number; low: number; high: number }

/**
 * Whether texels `voxel` km wide are read on this ground. `texelPx`: TEXEL_PX, or more where that would not fit the store. `floor`: the lowest
 * ground of the ball over its radius, km: what lies behind the round of that is not seen.
 */
export function reads(v: GroundView, radius: number, floor: number, texelPx: number, g: Patch, voxel: number): boolean {
  const m = radius + (g.low + g.high) / 2, r = Math.hypot(g.reach, (g.high - g.low) / 2), to = g.mid.map((x, i) => x * m - v.eye[i]!) as V3, l = Math.hypot(...to), d = Math.hypot(...v.eye);
  // Texels grow smaller away from the middle of a face, as the shader's land_level has it.
  // |d u - h v|² = (d - h)² + d h |u - v|². A missing child's inherited height range cannot extend its footprint sideways.
  const lateral = Math.hypot(g.mid[0] * d - v.eye[0], g.mid[1] * d - v.eye[1], g.mid[2] * d - v.eye[2]) - g.reach * d / radius;
  const vertical = Math.max(0, radius + g.low - d, d - radius - g.high);
  const near = Math.max(l - r, Math.hypot(vertical, lateral > 0 ? lateral * Math.sqrt((radius + g.low) / d) : 0));
  const width = voxel * Math.max(...g.mid.map(Math.abs)) ** 1.5, fine = (angle: number) => width > 0.5 * angle * near;
  if (!fine(texelPx / v.focalPx)) return false;
  // The vertical to the ground intersects the patch bound when radius * |mid - eye / d| <= reach.
  if (l <= r || lateral <= 0) return true;
  const bottom = radius + floor, off = Math.acos(Math.min(1, Math.max(-1, dot(v.eye, g.mid) / d))) - g.reach / radius;
  if (off > Math.acos(Math.min(1, bottom / d)) + Math.acos(Math.min(1, bottom / (radius + g.high)))) return false;
  // How far beside the picture all of it lies, radians.
  const ahead = -dot(to, v.axes[2]), wide = Math.asin(Math.min(1, r / l)), beside = (across: number, half: number) => Math.atan2(Math.abs(across), ahead) - Math.atan(MARGIN * half / v.focalPx) - wide;
  return fine(Math.max(texelPx / v.focalPx, UNSEEN * Math.max(beside(dot(to, v.axes[0]), v.widthPx / 2), beside(dot(to, v.axes[1]), v.heightPx / 2))));
}
/** Middle and reach of a page, without its heights. */
export function patchOf(radiusKm: number, face: number, level: number, i: number, j: number): Pick<Patch, 'mid' | 'reach'> {
  const at = (a: number, b: number) => direction(face, 2 * (i + a) / 2 ** level - 1, 2 * (j + b) / 2 ** level - 1), mid = at(0.5, 0.5);
  return { mid, reach: radiusKm * Math.max(...[at(0, 0), at(1, 0), at(0, 1), at(1, 1)].map(c => Math.hypot(...c.map((x, k) => x - mid[k]!)))) };
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The width in pixels that lets the pages fit: it widens when more are read than there is room for, and comes back when there is room. */
export function fitted(texelPx: number, read: number, room: number): number {
  if (read > room) return texelPx * Math.min(Math.sqrt(read / (0.9 * room)), 1.5);
  return Math.max(TEXEL_PX, read < 0.75 * room ? texelPx * Math.max(Math.sqrt(Math.max(read, 1) / (0.85 * room)), 0.9) : texelPx);
}
export const texelKm = (radiusKm: number) => (level: number) => texelM(radiusKm, level);

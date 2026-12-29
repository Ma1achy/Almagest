/**
 * Views from lamps: what stands between a place and one of the few strongest lamps near the eye, seen from that lamp. Each has one layer of the sun view's depth array behind the sun's squares: a lamp that
 * points somewhere fills it with one picture, one that shines all round has six, a face of a cube each. lamp-view.wgsl reads them; lamps without a view throw no shadow.
 */
import type { V3 } from '../matter/types';
import { SQUARES, TEXELS, dot } from './view';

/** Most lamps with a view, and vec4 a lamp in the shaders' lists. */
export const LAMP_VIEWS = 4, LAMP_ROWS = 4, LAMP_VIEW_BYTES = LAMP_VIEWS * LAMP_ROWS * 16;
/** Places where a lamp's light lands and goes on, of each lamp, and bytes of all of them (lamp-lands.wgsl). */
export const LAMP_BACKS = 32, LAMP_BACK_BYTES = LAMP_VIEWS * LAMP_BACKS * 48;
/** Texels across a face of a lamp that shines all round: three across, two down. */
export const FACE = Math.floor(TEXELS / 3), FACES = 6;
/** Farther than this from a lamp nothing throws its shadow, m; and no lamp farther than this from the eye has a view. */
export const LAMP_REACH_M = 60;
/** A lamp's view on the view's axes, m from the eye. `tan`: of half its picture's angle; 0: it shines all round, on the axes x, y, z. `key`: another name whenever it lies otherwise among still things. */
export interface LampView { key: string; at: V3; x: V3; y: V3; z: V3; tan: number; near: number }

/** Which slot, and so which row of the list of lamps, each view has: that of the picture before where it can be. */
export function slotsOf(views: readonly LampView[], before: readonly string[]): number[] {
  const free = new Set(views.map((_, i) => i)), out = views.map(v => { const s = before.indexOf(v.key); return s >= 0 && free.delete(s) ? s : -1; });
  return out.map(s => { if (s >= 0) return s; const [n] = free; free.delete(n!); return n!; });
}
/** Four vec4 a view, by slot: place, nearest depth; three axes with the tangent, the layer and nothing. */
export function lampWords(bySlot: readonly LampView[]): Float32Array<ArrayBuffer> {
  const f = new Float32Array(LAMP_VIEW_BYTES / 4);
  bySlot.forEach((v, i) => f.set([...v.at, v.near, ...v.x, v.tan, ...v.y, SQUARES.length + i, ...v.z, 0], 4 * LAMP_ROWS * i));
  return f;
}
/** May a thing this far from the eye, so large, throw a shadow of this lamp? */
export function inLamp(v: LampView, at: V3, reachM: number): boolean {
  const q = at.map((x, i) => x - v.at[i]!) as unknown as V3, far = Math.hypot(...q);
  if (far - reachM > LAMP_REACH_M || far + reachM < v.near) return false;
  if (!v.tan) return true;
  // The picture is square: its corners lie farther out than its sides.
  const c = dot(q, v.z), r = Math.sqrt(Math.max(far * far - c * c, 0)), t = v.tan * Math.SQRT2, k = Math.hypot(1, t);
  return (r - t * c) / k < reachM;
}
/** Width of a texel of its picture at this distance, m. */
export const lampTexel = (v: LampView, farM: number): number => v.tan ? 2 * v.tan * farM / TEXELS : 2 * farM / FACE;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Axes of a picture that looks along `z`. */
export function lookAxes(z: V3): { x: V3; y: V3; z: V3 } { const s = cross(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z), l = Math.hypot(...s), x: V3 = [s[0] / l, s[1] / l, s[2] / l]; return { x, y: cross(z, x), z }; }

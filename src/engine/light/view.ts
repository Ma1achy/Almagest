/**
 * The sun view: a picture of the things near the eye as the strongest source sees them, three squares about the eye, each eight times as wide as the one before.
 * `view_share` (view.wgsl) reads it. A square lies still on axes fixed to the ground and moves on in whole texels, so an edge of a shadow never crawls with the eye.
 */
import type { V3 } from '../../core/matter-types';

export const TEXELS = 1024, SQUARES = [32, 256, 2048] as const, DEEP_M = 4096;
/** The farthest a blocker is looked for when the blur is guessed, m. */
const MOST_M = 200;
/** A square is moved when the eye is this share of its width from its middle, in steps of it. */
const STEP = 1 / 16;
export const VIEW_BYTES = 128;
/** What stands before the source: how far across it on the light's axes x and y, and half its width, all in half widths of the source. */
export type Before = readonly [x: number, y: number, r: number];
/** Places of the source looked at for a shadow's edge when a moon hides some: about ten of them are to be left. */
const LEFT = 10, MOST_LOOKS = 80;
/** Share of a disc of radius 1 that another one leaves free. */
export function leftOf([x, y, r]: Before): number {
  const d = Math.hypot(x, y); if (d >= 1 + r) return 1; if (d <= Math.abs(1 - r)) return r >= 1 ? 0 : 1 - r * r;
  const a = Math.acos((d * d + 1 - r * r) / (2 * d)), b = Math.acos((d * d + r * r - 1) / (2 * d * r)); return 1 - (a - Math.sin(2 * a) / 2 + r * r * (b - Math.sin(2 * b) / 2)) / Math.PI;
}

export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

export interface SunAxes { x: V3; y: V3; z: V3 }
/** Axes across the light, fixed to the frame the light's direction `to` is given in. */
export function sunAxes(to: V3): SunAxes { const x = unit(cross(Math.abs(to[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], to)); return { x, y: cross(to, x), z: to }; }

/** The middle of a square in the frame, on the light's axes: near the eye, on a lattice of the frame. */
export function middle(eyeM: V3, a: SunAxes, width: number): V3 {
  const step = width * STEP;
  return [a.x, a.y, a.z].map(v => Math.round(dot(eyeM, v) / step) * step) as unknown as V3;
}
/** A sun that has gone on by less than a quarter of a texel at a square's edge, radians, leaves the view as it is: the same angle for every square. */
export const SUN_STEP = 1 / (2 * TEXELS);

/** What the shader gets. `on`: a direction of the frame on the view's axes. `eyeM`: the eye in the frame. `world`: row of the sphere the eye is by; `bare`: its ground is darkened by the join. */
export function viewWords(src: number, wide: number, a: SunAxes, middles: readonly V3[], eyeM: V3, on: (v: V3) => V3, world: number, bare: boolean, before: Before | null = null): Float32Array<ArrayBuffer> {
  const f = new Float32Array(VIEW_BYTES / 4), u = new Uint32Array(f.buffer), eye = [dot(eyeM, a.x), dot(eyeM, a.y), dot(eyeM, a.z)];
  f.set([...on(a.x), 0, ...on(a.y), wide, ...on(a.z), DEEP_M], 0);
  u[3] = src;
  middles.forEach((m, k) => f.set([m[0] - eye[0]!, m[1] - eye[1]!, m[2] - eye[2]!, SQUARES[k]! / 2], 12 + 4 * k));
  f.set([MOST_M, world, Number(bare)], 24);   // and how many lamps have a view (sun.ts)
  if (before) f.set([...before, Math.min(MOST_LOOKS, Math.max(LEFT, Math.round(LEFT / Math.max(leftOf(before), 1e-3))))], 28);
  return f;
}
/** No view: everything is seen. */
export function noView(): Float32Array<ArrayBuffer> { const f = new Float32Array(VIEW_BYTES / 4); new Uint32Array(f.buffer)[3] = 0xffffffff; return f; }

/** Has a thing a part in a square? `at`: from the square's middle, on the light's axes. Too small for a texel, it casts nothing. */
export const inSquare = (at: V3, reachM: number, width: number): boolean => reachM > width / TEXELS && reaches(at, reachM, width);
/** The same of a part of a thing: small parts together do cast a shadow. */
export const reaches = (at: V3, reachM: number, width: number): boolean => Math.abs(at[0]) < width / 2 + reachM && Math.abs(at[1]) < width / 2 + reachM && Math.abs(at[2]) < DEEP_M + reachM;

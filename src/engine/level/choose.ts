import { largest } from './visible';
import type { CameraState } from '../../core/camera/state';
import type { AnyKind, Level } from '../kind';
import type { Seen } from '../things/items';

export const ERROR_PX = 1;
/** A share of its light that a level may get wrong for each pixel of error allowed. */
export const LIGHT_ERROR = 0.01;
/** Radius in pixels under which a thing is left out. */
export const LEAST_PX = 0.4;
/** Radius in pixels between which the mesh of a thing that can be a point fades into it: over `point` there is only the mesh, under `mesh` only the point. */
export const POINT_PX = { point: 3, mesh: 1.5 } as const;
/** Most things in one picture; over it those that look smallest are left out, and counted. */
export const MOST_ITEMS = 4096;

/** How far a level may be off here: a length, m, and a share of its light. */
export interface LevelChoice { lengthM: number; light: number; pxPerM?: number }
/** An error of `e` pixels at this distance. */
export const inPixels = (distM: number, focalPx: number, e: number): LevelChoice => ({ lengthM: e * distM / focalPx, light: LIGHT_ERROR * e, pxPerM: focalPx / distM });
export const DETAIL_STEP = 1.19;
/** The coarsest level that is off by less; the finest if none is. */
export function wanted(levels: readonly Level<any>[], data: unknown, off: LevelChoice,
  errorAt: (i: number) => LevelChoice = i => levels[i]!.error(data), previous = -1): number {
  const i = levels.findIndex((_, index) => {
    const x = errorAt(index);
    const margin = index < previous ? DETAIL_STEP : 1;
    return x.lengthM * margin < off.lengthM && x.light * margin <= off.light;
  });
  return i < 0 ? levels.length - 1 : i;
}
/** That level, or the finest ready one below it. Level 0 is always ready. */
export function choose(kind: AnyKind, data: unknown, off: LevelChoice, ready: (level: number) => boolean,
  errorAt?: (i: number) => LevelChoice, previous?: number): { want: number; draw: number } {
  const preview = import.meta.env.DEV ? kind.previewLevel?.(data) : undefined;
  const want = preview ?? wanted(kind.levels, data, off, errorAt, previous);
  let draw = want;
  while (draw > 0 && !ready(draw)) draw--;
  return { want, draw };
}

/** Can the ball round it be in the picture? Behind the eye and past the sides it is not. */
export function inView(s: Seen, camera: Pick<CameraState, 'width' | 'height'>, focalPx: number): boolean {
  const r = s.entry.reachM, [x, y, z] = s.at;
  if (s.originM <= r) return true;
  if (z > r) return false;
  const w = 0.5 * camera.width / focalPx, h = 0.5 * camera.height / focalPx;
  return (Math.abs(x) + w * z) / Math.hypot(1, w) < r && (Math.abs(y) + h * z) / Math.hypot(1, h) < r;
}

/** Not where the kind shows it at all. */
export const outOfRange = (s: Seen): boolean => { const r = s.entry.kind.rangeM?.(s.entry.item.data); return !!r && (s.originM + s.entry.reachM < r[0] || s.distM > r[1]); };
/** Radius a thing seems to have, over its distance; without end for what the eye is in. */
const wide = (s: Seen) => s.originM <= s.entry.reachM ? Infinity : s.entry.reachM / s.originM;
/**
 * What goes into the picture, the nearest first: large enough and in view. Over the cap the largest in the picture stay: a wood at the far side of a meadow and the tree in front of it, before
 * the smallest of the blades between. Same outcome for any order of `all`.
 */
export function pick(all: Iterable<Seen>, camera: Pick<CameraState, 'width' | 'height'>, focalPx: number, most = MOST_ITEMS, previous?: ReadonlySet<string>): { items: Seen[]; small: number; over: number } {
  let small = 0;
  const kept: Seen[] = [];
  for (const s of all) {
    if (outOfRange(s)) continue;
    // From there on it is a point of light (surface/points.ts).
    if (s.entry.kind.point && s.entry.reachM * focalPx < POINT_PX.mesh * s.originM) continue;
    if (s.entry.reachM * focalPx < LEAST_PX * s.originM) { small++; continue; }
    if (inView(s, camera, focalPx)) kept.push(s);
  }
  const near = (a: Seen, b: Seen) => a.distM - b.distM || a.originM - b.originM || (a.entry.key < b.entry.key ? -1 : 1), over = Math.max(0, kept.length - most);
  if (over) {
    const selected = largest(kept.map(s => ({ s, key: s.entry.key, radiusPx: wide(s) * focalPx })), most, previous);
    kept.length = 0;
    for (const { s } of selected) kept.push(s);
  }
  return { items: kept.sort(near), small, over };
}

export const unit = (x: number) => Math.min(Math.max(x, 0), 1);
export function asPoint(s: Seen, focalPx: number): number {
  if (!s.entry.kind.point) return 0;
  const x = unit((POINT_PX.point - s.entry.reachM * focalPx / Math.max(s.originM, 1e-9)) / (POINT_PX.point - POINT_PX.mesh));
  return x * x * (3 - 2 * x);
}

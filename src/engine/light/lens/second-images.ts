/**
 * The second image of a star behind a hole: inside the ring, on the far side of the hole, mostly fainter. The pass that places stars has one record a star, so the page puts a copy of
 * each star that has a visible one at the end of the list, with a weight below zero. Without a hole that pass skips such weights, so a copy can never be drawn as a star of its own.
 */
import type { RayTable } from './mass/table';

/** Fainter than this share of the star itself it is left out. */
export const LEAST = 0.004;
/** Copies at most: they are for the few stars that stand near the line through the hole. */
export const COPIES = 4096;
type V3 = readonly number[];
const dot = (a: V3, b: V3) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** Angle swept round the hole from the eye to a star, and the eye's distance from the hole over the star's; null: it stands before the hole. `star` and `hole` from the eye, any one unit. */
export function behind(star: V3, hole: V3): { round: number; near: number } | null {
  const h = Math.hypot(...hole), to = hole.map(x => x / h), past = star.map((x, i) => x - hole[i]!), along = dot(past, to);
  if (along <= 0) return null;
  return { round: Math.PI - Math.atan2(Math.sqrt(Math.max(dot(past, past) - along * along, 0)), along), near: h / Math.hypot(...past) };
}
/** Numbers of the stars whose second image is worth drawing, brightest images first, COPIES at most. `at(i)`: star i from the eye. */
export function withSecond(count: number, at: (i: number) => V3, hole: V3, rays: RayTable): number[] {
  const found: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const b = behind(at(i), hole);
    if (!b) continue;
    const gain = rays.images(b.round, b.near)[1].gain;
    if (gain > LEAST) found.push([i, gain]);
  }
  return found.sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, COPIES).map(f => f[0]);
}

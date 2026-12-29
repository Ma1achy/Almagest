// What lies past the edge of a solved map. Holding the last row (clamping) draws that row out to the horizon as parallel streaks: that was the cause of the
// lines in the folds, the ice front and the travertine. Here the map is folded back at its edges, inside a band the owner allows, and the fold wanders,
// so the ground goes on in the same style, meets the map without a step, and shows neither streaks nor a mirror line.
import { flat } from './noise.ts';

/** Way back into a map: 0 at the edge, up to `deep` and back again. */
export const folded = (out: number, deep: number): number => { let q = out / (2 * deep); q -= Math.floor(q); q *= 2 * deep; return q < deep ? q : 2 * deep - q; };
export const at = { x: 0, y: 0 };
/** How much of the map may be repeated past each side, m from that side: where a map is one-sided (sea in front, ice behind) only the part of that side's own kind. */
export interface Band { size: number; low?: readonly [number, number]; high?: readonly [number, number]; seed?: number }
/** Sets `at` to the place in the map that stands for (x, y). Inside the map it is the place itself. */
export function past(B: Band, x: number, y: number): void {
  const S = B.size, e = Math.max(-x, x - S, -y, y - S); at.x = x; at.y = y; if (e <= 0) return;
  // the wander grows from zero at the edge, slower than the distance, so ground is bent but never folded over itself
  const s = B.seed ?? 1, a = 0.14 * S * Math.min(1, e / (0.6 * S)), l = 0.9 * S, X = x + a * flat(x / l, y / l, s + 901), Y = y + a * flat(x / l, y / l, s + 902), one = (v: number, q: 0 | 1) => (v < 0 ? folded(-v, B.low?.[q] ?? S) : v > S ? S - folded(v - S, B.high?.[q] ?? S) : v);
  at.x = one(X, 0); at.y = one(Y, 1);
}

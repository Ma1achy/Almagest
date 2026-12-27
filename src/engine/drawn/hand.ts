import { noise1, unit } from './placement/chance';
import type { Hand } from './placement/grow';

/**
 * How the owner's pen behaves, measured in the scans (docs/drawn-modes.md, part 7; tools/drawn/measure.py). Middle values; the
 * spread is given beside them. Marks made from these are MADE marks: they are never mixed into the owner's sheets.
 */
export const HAND = {
  start: 1.04, end: .62,          // width at the two ends against the middle
  vary: .27,                      // width change along a line
  wander: .12,                    // off a smooth curve, in line widths
  dot: { long: 1.39, spread: .4 } // length to width of a dot
} as const;

export interface Stroke { x: Float32Array; y: Float32Array; w: Float32Array; n: number }

let learned: Hand | null = null;
/** From now on every line is grown from the learned hand; without one, from the middle values above. */
export const setHand = (h: Hand | null) => { learned = h; };

/** Gives a clean path the owner's weight and wander. Everything is read along the line's own length, in line widths from its start: `from` lets it begin later. */
export function byHand(path: ArrayLike<number>, width: number, seed: number, wobble = 1, from = 0): Stroke {
  if (learned && !from) return learned.stroke(path, width, seed, 'any', Math.min(wobble, 1.3));
  const n = path.length / 2, x = new Float32Array(n), y = new Float32Array(n), w = new Float32Array(n), s = new Float32Array(n);
  for (let i = 1; i < n; i++) s[i] = s[i - 1]! + Math.hypot(path[2 * i]! - path[2 * i - 2]!, path[2 * i + 1]! - path[2 * i - 1]!);
  const len = s[n - 1]! || 1, soft = Math.min(.35 * len, 6 * width);
  const lean = 1 + .5 * (unit(seed, 91) - .5), lift = HAND.end * (.75 + .5 * unit(seed, 92));
  for (let i = 0; i < n; i++) {
    const a = Math.max(i - 1, 0), b = Math.min(i + 1, n - 1), tx = path[2 * b]! - path[2 * a]!, ty = path[2 * b + 1]! - path[2 * a + 1]!, l = Math.hypot(tx, ty) || 1;
    const q = s[i]! / width + from, off = wobble * HAND.wander * width * (1.6 * noise1(seed, q / 14) + .5 * noise1(seed + 1, q / 4));
    x[i] = path[2 * i]! - ty / l * off; y[i] = path[2 * i + 1]! + tx / l * off;
    const head = Math.min(s[i]! / soft, 1), tail = Math.min((len - s[i]!) / soft, 1);
    w[i] = width * (1 + 1.1 * HAND.vary * noise1(seed + 2, q / 9)) * (HAND.start * lean + (1 - HAND.start * lean) * head) * (lift + (1 - lift) * Math.sqrt(tail));
  }
  return { x, y, w, n };
}

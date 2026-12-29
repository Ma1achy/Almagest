/** A bird as a level draws it: head, feathers, corners, places (fauna/bird.wgsl reads them back). What each feather is made of is mixed here from the engine's few substances. */
import type { Made } from '../engine/kind';
import { mixOf, type Dose } from '../engine/matter/feather';
import { birdForm, type Bird } from './bird-core';

export const HOWS = ['swims', 'stands', 'flies', 'glides', 'runs off', 'walks'] as const;
export type How = typeof HOWS[number];
/** Moments kept of a loop: a wing goes through 100 degrees and back. */
const FRAMES = [12, 1, 16, 1, 16, 12];
export const BIRD_HEAD = 8, FEATHER = 11;
/** Words a feather as the builder gives them: 15, then four coats of seven doses. */
const GIVEN = 43;
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
/** Half precision, rounded to the nearest; what is too small for it is nought. */
function half(x: number): number {
  F32[0] = x; const b = U32[0]!, s = b >>> 16 & 0x8000, e = (b >>> 23 & 255) - 112, m = b & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | Math.min(0x7bff, (e << 10 | m >> 13) + (m >> 12 & 1));
}
const pair = (a: number, b: number) => (half(a) | half(b) << 16) >>> 0;
const mixes = new Map<string, number>();
/** One coat in a word: three substances with their shares, or, marked in the top bits, a layer (nm) and the share of barbules that hold it, over dark ones. */
export function coat(d: Dose): number {
  if (d.film > 0) return (1 << 28 | Math.round(255 * Math.min(1, d.blue > 0 ? d.blue : 1)) << 12 | Math.min(4095, Math.round(d.film))) >>> 0;
  // Doses a twentieth apart look the same.
  const step = (x: number) => Math.round(20 * Math.log(1 + 30 * x)), key = [d.dark, d.rust, d.yellow, d.red, d.blue].map(step).join() + (d.blue > 0 ? `,${Math.round(d.peak / 10)}` : ''), had = mixes.get(key);
  if (had !== undefined) return had;
  const { of, share } = mixOf(d), made = (of[0] | of[1] << 4 | of[2] << 8 | Math.round(255 * share[0]) << 12 | Math.round(255 * share[1]) << 20) >>> 0;
  if (mixes.size > 20000) mixes.clear();
  mixes.set(key, made); return made;
}
export function bird(b: Bird, detail: number): Made {
  const f = birdForm(b, FRAMES[b.how]!, detail), n = f.feathers.length / GIVEN, corners = f.corners.length / 2, stills = f.still.length / 2, x = new Float32Array(f.feathers.buffer, f.feathers.byteOffset, f.feathers.length);
  const at = BIRD_HEAD + n * FEATHER, still = at + f.corners.length, moving = still + f.still.length, words = new Uint32Array(moving + f.moving.length);
  words.set([f.frames, stills, corners - stills, at, still, moving]); new Float32Array(words.buffer)[6] = f.halfM;
  for (let i = 0; i < n; i++) {
    const g = i * GIVEN, o = BIRD_HEAD + i * FEATHER, dose = (k: number): Dose => { const d = g + 15 + 7 * k; return { dark: x[d]!, rust: x[d + 1]!, yellow: x[d + 2]!, red: x[d + 3]!, blue: x[d + 4]!, peak: x[d + 5]!, film: x[d + 6]! }; };
    const crossed = x[g + 11]! > 0;
    words[o] = f.feathers[g]! | f.feathers[g + 1]! << 4 | (crossed ? 256 : 0);
    words[o + 1] = pair(x[g + 2]!, x[g + 3]!); words[o + 2] = pair(x[g + 4]!, x[g + 5]!); words[o + 3] = pair(x[g + 6]!, x[g + 7]!); words[o + 4] = pair(x[g + 8]!, x[g + 9]!); words[o + 5] = pair(x[g + 10]!, x[g + 12]!);
    words[o + 10] = pair(x[g + 13]!, x[g + 14]!);
    for (let k = 0; k < 4; k++) words[o + 6 + k] = k < 3 || crossed ? coat(dose(k)) : 0;
  }
  words.set(f.corners, at); words.set(f.still, still); words.set(f.moving, moving);
  return { index: Uint32Array.from(f.index), words };
}

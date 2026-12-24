/** From what the builder grew to what a level draws: words with the clip in front, the coat in shares of hairs, and a far form with fewer corners. */
import type { Made } from '../engine/kind';
import { clip, form, type Clip, type Fine, type Form, type Who } from './core';
import { coatWord } from './fur';

export const CORNER = 8, HEAD = 4;
/** Corners in one cube of `cell` m that go with the same bone become one. */
export function coarser(f: Form, cell: number): Form {
  const x = new Float32Array(f.words.buffer, f.words.byteOffset, f.words.length), n = f.words.length / CORNER, ids = new Map<string, number>(), to = new Uint32Array(n), first: number[] = [], sum: number[] = [];
  for (let i = 0; i < n; i++) {
    const o = i * CORNER, key = `${Math.floor(x[o]! / cell)},${Math.floor(x[o + 1]! / cell)},${Math.floor(x[o + 2]! / cell)},${f.words[o + 4]! & 255},${f.words[o + 5]! >>> 24}`;
    let k = ids.get(key); if (k === undefined) { ids.set(key, k = first.length); first.push(i); sum.push(0, 0, 0, 0); }
    to[i] = k; for (let j = 0; j < 3; j++) sum[4 * k + j]! += x[o + j]!; sum[4 * k + 3]! += 1;
  }
  const words = new Uint32Array(first.length * CORNER), y = new Float32Array(words.buffer), index: number[] = [];
  first.forEach((i, k) => { words.set(f.words.subarray(i * CORNER, (i + 1) * CORNER), k * CORNER); for (let j = 0; j < 3; j++) y[k * CORNER + j] = sum[4 * k + j]! / sum[4 * k + 3]!; });
  for (let i = 0; i < f.index.length; i += 3) { const a = to[f.index[i]!]!, b = to[f.index[i + 1]!]!, c = to[f.index[i + 2]!]!; if (a !== b && b !== c && c !== a) index.push(a, b, c); }
  return { words, index: Uint32Array.from(index), hair: new Uint32Array(0) };
}
/** Head: frames, bones, where the corners begin; the clip; the corners. */
function joined(c: Clip, corners: Uint32Array, index: Uint32Array): Made {
  const at = HEAD + c.words.length, words = new Uint32Array(at + corners.length);
  words.set([c.frames, c.bones, at, 0]); words.set(c.words, HEAD); words.set(corners, at);
  for (let o = at + 6; o < words.length; o += CORNER) if (words[o - 1]! >>> 24 !== 2) words[o] = coatWord(words[o]!);
  return { index: Uint32Array.from(index), words };
}
export interface Living { who: Who; gravity: number; day: number }
const HZ = 12;
export function skin(a: Living, f: Fine, cell = 0): Made { const g = form(a.who, f), s = cell ? coarser(g, cell) : g; return joined(clip(a.who, a.gravity, a.day, HZ), s.words, s.index); }
export function tufts(a: Living, f: Fine): Made { const { hair } = form(a.who, f); return joined(clip(a.who, a.gravity, a.day, HZ), hair, Uint32Array.from({ length: hair.length / CORNER }, (_, i) => i)); }

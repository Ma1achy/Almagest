/** From what the builder grew to what a level draws: words with the clip in front, the coat in shares of hairs, and the vertex rows. */
import type { Made } from '../../engine/kind';
import { form, type Clip, type Fine } from './core';
import { coatWord } from './fur';
import { roundFor, type Living } from './round';

export const CORNER = 8, HEAD = 4;
/** Head: frames, bones, where the corners begin; the clip; the corners. */
function joined(c: Clip, corners: Uint32Array, index: Uint32Array): Made {
  const at = HEAD + c.words.length, words = new Uint32Array(at + corners.length);
  words.set([c.frames, c.bones, at, 0]); words.set(c.words, HEAD); words.set(corners, at);
  for (let o = at + 6; o < words.length; o += CORNER) if (words[o - 1]! >>> 24 !== 2) words[o] = coatWord(words[o]!);
  return { index: Uint32Array.from(index), words };
}
export function skin(a: Living, f: Fine): Made { const g = form(a.who, f); return joined(roundFor(a).clip, g.words, g.index); }
export function tufts(a: Living, f: Fine): Made { const { hair } = form(a.who, f); return joined(roundFor(a).clip, hair, Uint32Array.from({ length: hair.length / CORNER }, (_, i) => i)); }

import { unfolded } from '../../surface/ball';
import { unpackHalf2 } from '../../../../core/memory/f16';
import type { Surface } from '../../surface/measure';
import type { Made } from '../../../../makers/shared/records/things';
import { BOUGH_HEAD, LIMB_WORDS, MARK_WORDS, SIDES } from './boughs';
import { treeLimbCorner, treeSprayCorner } from './spray.twin';

const inOrder = (count: number) => Uint32Array.from({ length: count }, (_, i) => i);
const way = (word: number) => unfolded((word << 16 >> 16) / 32767, (word >> 16) / 32767);

export function limbSurface({ words }: Made): Surface {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length), n = words[1]!, each = 6 * SIDES, p = new Float32Array(3 * each * n);
  for (let limb = 0, o = BOUGH_HEAD + MARK_WORDS * words[0]!; limb < n; limb++, o += LIMB_WORDS) {
    const a = [...f.subarray(o, o + 4)], b = [...f.subarray(o + 4, o + 8)], leaves = way(words[o + 8]!), arrives = way(words[o + 9]!);
    for (let v = 0; v < each; v++) p.set(treeLimbCorner(a, b, leaves, arrives, v)[0]!, 3 * (limb * each + v));
  }
  return { p, f: inOrder(each * n) };
}

export function spraySurface({ words }: Made, crown: readonly [number, number, number], sprays: number, lies: number): { readonly held: (size: number) => Surface } {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length), marks = words[0]!, told = [f[2]!, f[3]!, f[8]!, f[9]!], sideM = Math.sqrt(f[4]! / sprays), at = new Float32Array(3 * sprays), first = new Float32Array(18 * sprays);
  for (let number = 0; number < sprays && marks; number++) {
    const o = BOUGH_HEAD + MARK_WORDS * (number % marks), mark = [...unpackHalf2(words[o]!), ...unpackHalf2(words[o + 1]!)];
    at.set(treeSprayCorner(mark, number, marks, 0, 0, crown, told, lies, 0)[0]!.slice(0, 3), 3 * number);
    for (let corner = 0; corner < 6; corner++) first.set(treeSprayCorner(mark, number, marks, corner, 0, crown, told, lies, sideM)[0]!.slice(0, 3), 18 * number + 3 * corner);
  }
  const index = inOrder(6 * sprays);
  return { held: size => ({ p: first.map((x, i) => { const from = at[3 * Math.floor(i / 18) + i % 3]!; return from + size * (x - from); }), f: index }) };
}

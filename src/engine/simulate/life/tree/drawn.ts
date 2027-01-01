import { unfolded } from '../../surface/ball';
import { unpackHalf2 } from '../../../../core/memory/f16';
import type { Surface } from '../../surface/measure';
import type { Made } from '../../../../makers/shared/records/things';
import { BOUGH_HEAD, LIMB_WORDS, MARK_WORDS, SIDES } from './boughs';
import { treeLimbCorner, treeSprayCorner, treeStrewn } from './spray.twin';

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
export interface Sprays { readonly held: (size: number) => Surface; readonly ups: Float32Array; readonly stuffs: Uint8Array; readonly open: Float32Array; readonly times: (size: number) => Float32Array }
export function spraySurface({ words }: Made, crown: readonly [number, number, number], sprays: number): Sprays {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length), marks = words[0]!, grown = f[BOUGH_HEAD - 1]! > 0.5, told = [f[2]!, f[3]!, f[8]!, f[9]!], [headM, longM, share] = [f[BOUGH_HEAD - 4]!, f[BOUGH_HEAD - 3]!, f[BOUGH_HEAD - 2]!], sideM = Math.sqrt(f[4]! / sprays), index = inOrder(6 * sprays);
  const corner = (number: number, k: number, size: number) => { const o = BOUGH_HEAD + MARK_WORDS * (number % marks); const strewn = treeStrewn(headM, share, size * sideM); return treeSprayCorner([...unpackHalf2(words[o]!), ...unpackHalf2(words[o + 1]!)], way(words[o + 2]!), way(words[o + 3]!), grown, number, marks, k, 0, crown, strewn ? [...told.slice(0, 3), 0] : told, longM, strewn ? 0 : headM, share, size * sideM); };
  const ups = new Float32Array(3 * sprays), stuffs = new Uint8Array(sprays), open = new Float32Array(sprays);
  for (let number = 0; number < sprays && marks; number++) { const [middle, faces] = corner(number, 0, 1), at = unpackHalf2(words[BOUGH_HEAD + MARK_WORDS * (number % marks) + 1]!)[1]!; ups.set(faces!.slice(0, 3), 3 * number); stuffs[number] = middle![3]!; open[number] = at > 1.5 ? at - 2 : at; }
  return { ups, stuffs, open,
    held: size => { const p = new Float32Array(18 * sprays); for (let number = 0; number < sprays && marks; number++) for (let k = 0; k < 6; k++) p.set(corner(number, k, size)[0]!.slice(0, 3), 18 * number + 3 * k); return { p, f: index }; },
    times: size => Float32Array.from({ length: marks ? sprays : 0 }, (_, number) => corner(number, 0, size)[2]![2]!) };
}

// npx vite-node tools/build/tables/tree-bark.ts: the mean furrow, crust and moss of the bark of each tree, by the area of its coarsest mesh, and how much its branches beyond the limbs cover beside its leaves
import { writeFileSync } from 'node:fs';
import { TREES } from '../../../src/makers/life/flora/trees/all';
import { CORNER } from '../../../src/makers/life/flora/pack';
import { BOUGH_HEAD, boughs, LIMB_WORDS, MARK_WORDS } from '../../../src/engine/simulate/life/tree/boughs';
import { timber } from '../../../src/engine/simulate/life/tree/form';

const out: Record<string, number[]> = {};
function fineShare(species: string): number {
  const key = { species, stand: 1, g: 10 }, { index, words } = timber(key, 7), p = new Float32Array(words.buffer, words.byteOffset, words.length), { words: told } = boughs(key, 0), f = new Float32Array(told.buffer);
  let skin = 0;
  for (let i = 0; i < index.length; i += 3) skin += areaOf(p, [0, 1, 2].map(k => CORNER * index[i + k]!) as [number, number, number]);
  for (let limb = 0, o = BOUGH_HEAD + MARK_WORDS * told[0]!; limb < told[1]!; limb++, o += LIMB_WORDS) skin -= Math.PI * (f[o + 3]! + f[o + 7]!) * Math.hypot(f[o + 4]! - f[o]!, f[o + 5]! - f[o + 1]!, f[o + 6]! - f[o + 2]!);
  // source: a stalk shows its skin over pi as its width, as in kinds/life/herb/strokes.ts
  return Math.max(0, skin) / Math.PI / Math.max(1e-9, f[4]!);
}
function areaOf(p: Float32Array, [a, b, c]: readonly [number, number, number]): number {
  const u = [0, 1, 2].map(k => p[b + k]! - p[a + k]!), v = [0, 1, 2].map(k => p[c + k]! - p[a + k]!);
  return Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
}
for (const species of Object.keys(TREES).sort()) {
  const { index, words } = timber({ species, stand: 1, g: 10 }, 1), p = new Float32Array(words.buffer, words.byteOffset, words.length), sums = [0, 0, 0];
  let all = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => CORNER * index[i + k]!) as [number, number, number], area = areaOf(p, [a, b, c]);
    all += area;
    for (let k = 0; k < 3; k++) for (const at of [a, b, c]) sums[k]! += area * (words[at + 4]! >>> 8 * k & 255) / 765;
  }
  out[species] = [...sums.map(x => x / Math.max(all, 1e-12)), fineShare(species)].map(x => Number(x.toFixed(3)));
}
writeFileSync('src/engine/simulate/life/tree/bark.json', '{\n' + Object.entries(out).map(([id, means]) => `  ${JSON.stringify(id)}: ${JSON.stringify(means)}`).join(',\n') + '\n}\n');

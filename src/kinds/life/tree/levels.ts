import { meshLevels } from '../../../engine/simulate/surface/level/mesh';
import { compareCrowns, compareShoots } from '../../../engine/simulate/surface/bunches';
import { CORNER } from '../../../makers/life/flora/pack';
import { treeErrorM } from '../../../engine/simulate/life/tree/detail';
import { crown, formOf, leaves, timber, type FormKey } from '../../../engine/simulate/life/tree/form';
import type { Tree } from '../../../engine/simulate/life/tree/record';
import { partsOf } from '../../../engine/simulate/life/tree/parts';

const names = (name: string, from: number, to: number) =>
  Array.from({ length: 7 }, (_, i) => i + 1 >= from && i + 1 <= to ? name + (i + 1) : null);

// source: OURS, the crown of a tree without a mesh; the first four stand in until a mesh as fine is here, each while its sprays are some 2 px wide
export const SPRAYS = [2400, 9600, 24000, 48000, 96, 600] as const;
const FIRST = SPRAYS.length, STANDS = 4, step = (level: number) => level - FIRST + 1;
export const treeLevels = meshLevels<Tree, FormKey>({
  version: 'tree-7', of: t => t.form, scale: t => t.size,
  start: SPRAYS.map((n, at) => ({ corners: [24, 0, 6 * n], ...at < STANDS && { stands: true as const } })), whole: FIRST + 3,
  // source: tree/index.ts nominal crown and shoot errors and declared mesh bytes; without a mesh, half the side of a spray, where the sprays lay the ground of the crown four times over
  featureM: (t, at, level = step(at)) => at < FIRST ? Math.sqrt(Math.PI / SPRAYS[at]!) * t.crown[0] : level < 4
    ? Math.max(treeErrorM[level]! * Math.min(1, t.tallM / 20), treeErrorM[4] * 1.2 ** (4 - level))
    : treeErrorM[level]!,
  bytes: (_, level) => level < FIRST ? 0 : 2e6,
  meshes: [
    { names: names('wood', 1, 7), estimateMs: 400, rows: { stride: CORNER, keep: [] },
      make(key, level) {
        const made = timber(key, step(level));
        return key.log ? made : { ...made, parts: partsOf(key) };
      },
      radiusPx: l => step(l) === 1 ? 8 : undefined,
      compare: (near, other, key, reference) => {
        const shoots = reference(1);
        return compareCrowns(shoots, shoots, near, other, formOf(key).reachM);
      } },
    { names: names('leaves', 4, 7), estimateMs: 400, make: (key, level) => leaves(key, step(level)), compare: (a, b) => compareShoots(a, b) },
    { names: names('crown', 1, 3), estimateMs: 400, make: (key, level) => crown(key, step(level)), referenceSlot: 1,
      together: { base: 0, compare: (a, b, trunk, wood, k) => compareCrowns(a, b, trunk, wood, formOf(k).reachM) } },
  ],
});

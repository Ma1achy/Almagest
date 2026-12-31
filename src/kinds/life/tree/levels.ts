import { meshLevels } from '../../../engine/simulate/surface/level/mesh';
import { compareCrowns, compareShoots } from '../../../engine/simulate/surface/bunches';
import { CORNER } from '../../../makers/life/flora/pack';
import { treeErrorM } from '../../../engine/simulate/life/tree/detail';
import { crown, formOf, leaves, timber, type FormKey } from '../../../engine/simulate/life/tree/form';
import type { Tree } from '../../../engine/simulate/life/tree/record';
import { partsOf } from '../../../engine/simulate/life/tree/parts';

const names = (name: string, from: number, to: number) =>
  Array.from({ length: 7 }, (_, i) => i + 1 >= from && i + 1 <= to ? name + (i + 1) : null);

export const SPRAYS = 96;
export const treeLevels = meshLevels<Tree, FormKey>({
  version: 'tree-5', of: t => t.form, scale: t => t.size,
  start: [{ corners: [24, 0, 6 * SPRAYS] }], whole: 4,
  // source: tree/index.ts nominal crown and shoot errors and declared mesh bytes.
  featureM: (t, level) => level < 4
    ? Math.max(treeErrorM[level]! * Math.min(1, t.tallM / 20), treeErrorM[4] * 1.2 ** (4 - level))
    : treeErrorM[level]!,
  bytes: (_, level) => level ? 2e6 : 0,
  meshes: [
    { names: names('wood', 1, 7), estimateMs: 400, rows: { stride: CORNER, keep: [] },
      make(key, level) {
        const made = timber(key, level);
        return key.log ? made : { ...made, parts: partsOf(key) };
      },
      radiusPx: l => l === 1 ? 8 : undefined,
      compare: (near, other, key, reference) => {
        const shoots = reference(1);
        return compareCrowns(shoots, shoots, near, other, formOf(key).reachM);
      } },
    { names: names('leaves', 4, 7), estimateMs: 400, make: leaves, compare: (a, b) => compareShoots(a, b) },
    { names: names('crown', 1, 3), estimateMs: 400, make: crown, referenceSlot: 1,
      together: { base: 0, compare: (a, b, trunk, wood, k) => compareCrowns(a, b, trunk, wood, formOf(k).reachM) } },
  ],
});

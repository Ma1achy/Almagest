import { meshLevels } from '../../../engine/simulate/surface/level/mesh';
import { compareCrowns, compareShoots } from '../../../engine/simulate/surface/bunches';
import { CORNER } from '../../../makers/life/flora/pack';
import { bunchTriangles, treeBytes, treeErrorM, woodTriangles } from '../../../engine/simulate/life/tree/detail';
import { formOf, leaves, standingLeaves, timber, type FormKey } from '../../../engine/simulate/life/tree/form';
import { boughs, LIMBS, SIDES } from '../../../engine/simulate/life/tree/boughs';
import { ballError, halfSide, sprayError } from '../../../engine/simulate/life/tree/sprays';
import { TREES } from '../../../makers/life/flora/trees/all';
import type { Tree } from '../../../engine/simulate/life/tree/record';
import { partsOf } from '../../../engine/simulate/life/tree/parts';

// source: OURS, the first step of leaves that a tree near at hand has, its bunches one by one
const BUNCHES = 4, LAST = 7;
const names = (name: string) => Array.from({ length: LAST - BUNCHES + 1 }, (_, i) => name + (BUNCHES + i));

// source: OURS, the crown of a tree without a mesh; the first two by its outline alone until its marks are laid, the next two until a mesh as fine is here, the last four for good, each while its sprays are some 2 px wide
export const SPRAYS = [600, 9600, 24000, 48000, 96, 600, 2400, 9600] as const, BARE = 2;
// source: MEASURED on six trees (1 January 2027), up to this step a tree is held beside its own coarsest leaves and this wood, whose own fault is less than the one that is told
const BESIDE_LEAVES = 4, NEAR_WOOD = 5;
const FIRST = SPRAYS.length, STANDS = 4, step = (level: number) => level - FIRST + BUNCHES;
export const treeLevels = meshLevels<Tree, FormKey>({
  version: 'tree-12', of: t => t.form, scale: t => t.size,
  start: SPRAYS.map((n, at) => ({ corners: [at < BARE ? 24 : 6 * SIDES * LIMBS, 0, 6 * n], ...at >= BARE && { needs: 'boughs' }, ...at < STANDS && { stands: true as const } })), whole: FIRST,
  // source: detail.ts treeErrorM and sprays.ts, before a form is made; sprays that stand in for a mesh tell only their own size, or coarser ones that stay would take their place while the mesh is made
  featureM: (t, at) => at < BARE ? ballError(SPRAYS[at]!) * t.crown[0] : at < STANDS ? halfSide(SPRAYS[at]!) * t.crown[0] : at < FIRST ? sprayError(t.form.species, SPRAYS[at]!) * t.crown[0]
    : treeErrorM(TREES[t.form.species]!.leaf)[at - FIRST]!,
  bytes: (_, level) => level < FIRST ? 0 : treeBytes[level - FIRST]!,
  early: { boughs: { estimateMs: 2, run: boughs } },
  meshes: [
    { names: names('wood'), estimateMs: 400, triangles: (_, level) => woodTriangles[level - FIRST], rows: { stride: CORNER, keep: [] },
      make(key, level) {
        const made = timber(key, step(level));
        return key.log ? made : { ...made, parts: partsOf(key) };
      },
      against: (key, level) => ({ near: timber(key, step(level) > BESIDE_LEAVES ? 7 : NEAR_WOOD) }),
      compare: (near, other, key) => {
        const shoots = standingLeaves(key);
        return compareCrowns(shoots, shoots, near, other, formOf(key).reachM, formOf(key).S.leaf.L);
      } },
    { names: names('leaves'), estimateMs: 400, triangles: ({ species }, level) => bunchTriangles(TREES[species]!.leaf)[level - FIRST], make: (key, level) => leaves(key, step(level)), compare: (a, b) => compareShoots(a, b) },
    { names: names('leaves').map(() => null) },
  ],
});

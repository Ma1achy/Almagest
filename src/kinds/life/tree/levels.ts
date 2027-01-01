import { meshLevels } from '../../../engine/simulate/surface/level/mesh';
import { compareCrowns, compareShoots } from '../../../engine/simulate/surface/bunches';
import { CORNER } from '../../../makers/life/flora/pack';
import { bunchTriangles, LEAVES, swellM, treeBytes, treeErrorM, woodTriangles } from '../../../engine/simulate/life/tree/detail';
import { formOf, leaves, standingLeaves, timber, woodStep, type FormKey } from '../../../engine/simulate/life/tree/form';
import { boughs, sprays, LIMBS, SIDES } from '../../../engine/simulate/life/tree/boughs';
import { ballError, halfSide, sprayError } from '../../../engine/simulate/life/tree/sprays';
import { TREES } from '../../../makers/life/flora/trees/all';
import type { Tree } from '../../../engine/simulate/life/tree/record';
import { partsOf } from '../../../engine/simulate/life/tree/parts';

const names = (name: string, of = (step: number) => step) => Array.from({ length: LEAVES.last - LEAVES.first + 1 }, (_, i) => name + of(LEAVES.first + i));

// source: OURS, the crown of a tree without a mesh; the first by its outline alone until its marks are laid, the next three by its marks until it has grown, the last four by its own grown leaves and for good, each while its sprays are some 2 px wide
export const SPRAYS = [600, 2400, 9600, 48000, 96, 600, 2400, 9600] as const, BARE = 1;
// source: MEASURED on six trees (1 January 2027), up to this step a tree is held beside its own coarsest leaves and this wood, whose own fault is less than the one that is told
const BESIDE_LEAVES = 4, NEAR_WOOD = 5;
const FIRST = SPRAYS.length, STANDS = 4, step = (level: number) => level - FIRST + LEAVES.first;
export const treeLevels = meshLevels<Tree, FormKey>({
  version: 'tree-21', of: t => t.form, scale: t => t.size,
  start: SPRAYS.map((n, at) => ({ corners: [at < BARE ? 24 : 6 * SIDES * LIMBS, 0, 6 * n], ...at >= BARE && { needs: at < STANDS ? 'boughs' : 'sprays' }, ...at < STANDS && { stands: true as const } })), whole: FIRST,
  // source: detail.ts treeErrorM and sprays.ts, before a form is made; sprays that stand in for a mesh tell only their own size, or coarser ones that stay would take their place while the mesh is made
  featureM: (t, at) => at < BARE ? ballError(SPRAYS[at]!) * t.crown[0] : at < STANDS ? halfSide(SPRAYS[at]!) * t.crown[0] : at < FIRST ? sprayError(t.form.species, SPRAYS[at]!) * t.crown[0]
    : treeErrorM(TREES[t.form.species]!.leaf, sprayError(t.form.species, SPRAYS[FIRST - 1]!) * t.crown[0])[at - FIRST]!,
  bytes: (_, level) => level < FIRST ? 0 : treeBytes[level - FIRST]!,
  // source: MEASURED on four cold jumps to the meadow on the twin (1 January 2027, load 55 to 110), the median of 82 is 39 ms
  early: { boughs: { estimateMs: 40, run: boughs }, sprays: { estimateMs: 400, run: key => sprays(key), alone: true } },
  meshes: [
    { names: names('wood', woodStep), estimateMs: 400, triangles: (_, level) => woodTriangles[level - FIRST], rows: { stride: CORNER, keep: [] },
      make(key, level) {
        const made = timber(key, woodStep(step(level)));
        return key.log ? made : { ...made, parts: partsOf(key) };
      },
      against: (key, level) => ({ near: timber(key, woodStep(step(level)) > BESIDE_LEAVES ? 7 : NEAR_WOOD) }),
      compare: (near, other, key) => {
        const shoots = standingLeaves(key);
        return compareCrowns(shoots, shoots, near, other, formOf(key).reachM, formOf(key).S.leaf.L);
      } },
    { names: names('leaves'), estimateMs: 400, triangles: ({ species }, level) => bunchTriangles(TREES[species]!.leaf)[level - FIRST], make: (key, level) => leaves(key, step(level)), compare: (a, b, key, _, level) => { const held = compareShoots(a, b), swells = Math.max(...formOf(key).shoots.map(shoot => swellM(shoot, step(level)))); return { ...held, projectedM: Math.max(held.projectedM, swells) }; } },
    { names: names('leaves').map(() => null) },
  ],
});

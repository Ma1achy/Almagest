export * from './world';
import { tree as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { leafDressWgsl } from '../../../engine/render/matter/dress/text';
import floraWgsl from '../../../engine/render/shaders/flora.wgsl?raw';
import sprayWgsl from './spray.wgsl?raw';
import treeWgsl from './draw.wgsl?raw';
import { BARE, SPRAYS } from './levels';
import { SPRAY_STEPS } from '../../../engine/simulate/life/tree/sprays';
import { BOUGH_HEAD, LIMB_WORDS, MARK_WORDS } from '../../../engine/simulate/life/tree/boughs';

export const tree = drawnKind(world, { wgsl: `${floraWgsl}\nconst TREE_SPRAYS = array<u32, ${SPRAYS.length}>(${SPRAYS.map(n => n + 'u').join()});\nconst TREE_STEP = array<u32, ${SPRAYS.length}>(${SPRAYS.map(n => SPRAY_STEPS.indexOf(n) + 'u').join()});\nconst TREE_FIRST = ${SPRAYS.length}u;\nconst TREE_BARE = ${BARE}u;\nconst BOUGH_HEAD = ${BOUGH_HEAD}u;\nconst STEPS_TOLD = ${SPRAY_STEPS.length}u;\nconst MARK_WORDS = ${MARK_WORDS}u;\nconst LIMB_WORDS = ${LIMB_WORDS}u;\n${leafDressWgsl}\n${sprayWgsl}\n${treeWgsl}`, sky: true, covers: SPRAYS.length });

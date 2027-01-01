export * from './world';
import { tree as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { leafDressWgsl } from '../../../engine/render/matter/dress/text';
import floraWgsl from '../../../engine/render/shaders/flora.wgsl?raw';
import treeWgsl from './draw.wgsl?raw';
import { SPRAYS } from './levels';

export const tree = drawnKind(world, { wgsl: `${floraWgsl}\nconst TREE_SPRAYS = array<u32, ${SPRAYS.length}>(${SPRAYS.map(n => n + 'u').join()});\nconst TREE_FIRST = ${SPRAYS.length}u;\n${leafDressWgsl}\n${treeWgsl}`, sky: true });

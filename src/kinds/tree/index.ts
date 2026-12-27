export * from './world';
import { tree as world } from './world';
import { drawnKind } from '../../engine/kind';
import floraWgsl from '../../makers/flora/flora.wgsl?raw';
import treeWgsl from './tree.wgsl?raw';

export const tree = drawnKind(world, { wgsl: `${floraWgsl}\n${treeWgsl}`, sky: true });

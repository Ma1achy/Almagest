export * from './world';
import { tree as world } from './world';
import { drawnKind } from '../../engine/things/kind';
import floraWgsl from '../../makers/flora/draw.wgsl?raw';
import treeWgsl from './draw.wgsl?raw';

export const tree = drawnKind(world, { wgsl: `${floraWgsl}\n${treeWgsl}`, sky: true });

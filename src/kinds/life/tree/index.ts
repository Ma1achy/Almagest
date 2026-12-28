export * from './world';
import { tree as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import floraWgsl from '../../../engine/render/shaders/flora.wgsl?raw';
import treeWgsl from './draw.wgsl?raw';

export const tree = drawnKind(world, { wgsl: `${floraWgsl}\n${treeWgsl}`, sky: true });

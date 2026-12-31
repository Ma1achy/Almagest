export * from './world';
import { tree as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { leafDressWgsl } from '../../../engine/render/matter/dress/text';
import floraWgsl from '../../../engine/render/shaders/flora.wgsl?raw';
import treeWgsl from './draw.wgsl?raw';

export const tree = drawnKind(world, { wgsl: `${floraWgsl}\n${leafDressWgsl}\n${treeWgsl}`, sky: true });

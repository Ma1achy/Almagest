export * from './world';
import { herb as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import floraWgsl from '../../../engine/render/shaders/flora.wgsl?raw';
import herbWgsl from './draw.wgsl?raw';

export const herb = drawnKind(world, { wgsl: `${floraWgsl}\n${herbWgsl}`, sky: true });

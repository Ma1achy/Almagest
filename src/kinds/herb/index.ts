export * from './world';
import { herb as world } from './world';
import { drawnKind } from '../../engine/things/kind';
import floraWgsl from '../../makers/flora/draw.wgsl?raw';
import herbWgsl from './draw.wgsl?raw';

export const herb = drawnKind(world, { wgsl: `${floraWgsl}\n${herbWgsl}`, sky: true });

export * from './world';
import { herb as world } from './world';
import { drawnKind } from '../../engine/kind';
import floraWgsl from '../../makers/flora/flora.wgsl?raw';
import herbWgsl from './herb.wgsl?raw';

export const herb = drawnKind(world, { wgsl: `${floraWgsl}\n${herbWgsl}`, sky: true });

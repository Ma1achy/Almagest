export * from './world';
import { fern as world } from './world';
import { drawnKind } from '../../engine/things/kind';
import floraWgsl from '../../makers/flora/draw.wgsl?raw';
import fernWgsl from './draw.wgsl?raw';

export const fern = drawnKind(world, { wgsl: `${floraWgsl}\n${fernWgsl}` });

export * from './world';
import { fern as world } from './world';
import { drawnKind } from '../../engine/kind';
import floraWgsl from '../../makers/flora/flora.wgsl?raw';
import fernWgsl from './fern.wgsl?raw';

export const fern = drawnKind(world, { wgsl: `${floraWgsl}\n${fernWgsl}` });

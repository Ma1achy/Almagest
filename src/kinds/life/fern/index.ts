export * from './world';
import { fern as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { leafDressWgsl } from '../../../engine/render/matter/dress/text';
import floraWgsl from '../../../engine/render/shaders/flora.wgsl?raw';
import fernWgsl from './draw.wgsl?raw';

export const fern = drawnKind(world, { wgsl: `${floraWgsl}\n${leafDressWgsl}\n${fernWgsl}` });

export * from './world';
import { BLADES, herb as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { leafDressWgsl } from '../../../engine/render/matter/dress/text';
import floraWgsl from '../../../engine/render/shaders/flora.wgsl?raw';
import herbWgsl from './draw.wgsl?raw';

export const herb = drawnKind(world, { wgsl: `${floraWgsl}\n${leafDressWgsl}\nconst HERB_BLADES = array<u32, ${BLADES.length}>(${BLADES.map(n => n + 'u').join()});\nconst HERB_FIRST = ${BLADES.length}u;\n${herbWgsl}`, sky: true });

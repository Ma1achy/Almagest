export * from './world';
import { farWood as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import floraWgsl from '../../../engine/render/shaders/flora.wgsl?raw';

import wgsl from './draw.wgsl?raw';
import { HAND, OWN_M, OWN_HEIGHTS, SOME } from './world';

export const farWood = drawnKind(world, { wgsl: `const FAR_WOOD_OWN = vec3f(${[OWN_M, OWN_HEIGHTS, HAND].map(x => x.toFixed(1)).join(', ')});\nconst FAR_WOOD_SOME = vec4f(${[0, ...SOME].map(x => x.toFixed(1)).join(', ')});
${floraWgsl}
${wgsl}` });

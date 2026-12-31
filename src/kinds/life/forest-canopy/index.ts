export * from './world';
import { farWood as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import floraWgsl from '../../../engine/render/shaders/flora.wgsl?raw';

import wgsl from './draw.wgsl?raw';
import { GROWN, HAND, OWN_M, OWN_HEIGHTS, SOME } from './world';

export const farWood = drawnKind(world, { wgsl: `const FAR_WOOD_OWN = vec3f(${[OWN_M, OWN_HEIGHTS, HAND].map(x => x.toFixed(1)).join(', ')});\nconst FAR_WOOD_SOME = array<f32, ${SOME.length}>(${SOME.map(x => x.toFixed(1)).join(', ')});\nconst FAR_WOOD_LEAST = ${SOME[0].toFixed(1)};\nconst FAR_WOOD_GROWN = ${GROWN}u;
${floraWgsl}
${wgsl}` });

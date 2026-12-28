export * from './world';
import { fungi as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { oldWgsl } from '../../../engine/render/matter/dress/text';
import wgsl from './draw.wgsl?raw';

export const fungi = drawnKind(world, { wgsl: `${oldWgsl}\nconst FUNGI_MAT = 29u;\nconst FUNGI_SUN = 1e5;\n${wgsl}` });

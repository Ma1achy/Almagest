export * from './world';
import { laidThings as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { LEAF_M, substance } from '../../../core/physics/matter/substances/index';
import wgsl from './draw.wgsl?raw';

export const laidThings = drawnKind(world, { wgsl: `const LAID_LEAF = vec4u(${[1, 2, 3].map(k => `${substance(`maker leaf colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\nconst LAID_STONE = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\nconst LAID_THIN = ${LEAF_M};\n${wgsl}` });

export * from './world';
import { rockRoof as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { substance } from '../../../core/physics/matter/substances/index';
import wgsl from './draw.wgsl?raw';

export const rockRoof = drawnKind(world, { sky: true, wgsl: `const ROOF_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\n${wgsl}` });

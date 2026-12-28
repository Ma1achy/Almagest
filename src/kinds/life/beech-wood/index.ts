export * from './world';
import { beechWood as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { LEAF_M, substance } from '../../../core/physics/matter/substances/index';
import wgsl from './draw.wgsl?raw';

export const beechWood = drawnKind(world, { wgsl: `const BEECH_SOLID = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);
const BEECH_LEAF = vec4u(${[1, 2, 3].map(k => `${substance(`maker leaf colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);
const BEECH_DRY = vec4u(${[1, 2, 3].map(k => `${substance(`maker dry leaf colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);
const BEECH_THICK = ${LEAF_M};
${wgsl}` });

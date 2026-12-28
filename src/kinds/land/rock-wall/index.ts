export * from './world';
import { rockWall as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { substance } from '../../../makers/shared/stuffs/substances';
import wgsl from './draw.wgsl?raw';

export const rockWall = drawnKind(world, { wgsl: `const WALL_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\n${wgsl}` });

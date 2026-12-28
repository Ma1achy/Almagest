export * from './world';
import { floatingIsle as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { substance } from '../../../makers/shared/stuffs/substances';
import wgsl from './draw.wgsl?raw';

export const floatingIsle = drawnKind(world, { wgsl: `const ISLE_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\n${wgsl}` });

export * from './world';
import { groundPieces as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { substance } from '../../../core/physics/matter/substances/index';
import wgsl from './draw.wgsl?raw';
import { ROUGH, FAR } from './world';

export const groundPieces = drawnKind(world, { wgsl: `const MAKER_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\nconst ROUGH_AT = array<u32, ${ROUGH.index.length}>(${[...ROUGH.index].map(i => `${i}u`).join(', ')});\nconst ROUGH_FAR = ${FAR.toFixed(3)};\n${wgsl}` });

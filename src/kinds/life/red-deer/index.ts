export * from './world';
import { redDeer as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import faunaWgsl from './corners.wgsl?raw';
import deerWgsl from './draw.wgsl?raw';

export const redDeer = drawnKind(world, { wgsl: `${faunaWgsl}\n${deerWgsl}` });

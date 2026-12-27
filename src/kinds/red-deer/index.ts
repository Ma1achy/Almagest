export * from './world';
import { redDeer as world } from './world';
import { drawnKind } from '../../engine/kind';
import faunaWgsl from '../../makers/fauna/fauna.wgsl?raw';
import deerWgsl from './deer.wgsl?raw';

export const redDeer = drawnKind(world, { wgsl: `${faunaWgsl}\n${deerWgsl}` });

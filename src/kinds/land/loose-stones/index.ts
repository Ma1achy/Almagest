export * from './world';
import { looseStones as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import { planesWgsl } from './shape';
import wgsl from './draw.wgsl?raw';

export const looseStones = drawnKind(world, { wgsl: `${planesWgsl()}\n${wgsl}` });

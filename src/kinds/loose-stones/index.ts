export * from './world';
import { looseStones as world } from './world';
import { drawnKind } from '../../engine/kind';
import { planesWgsl } from './shape';
import wgsl from './stones.wgsl?raw';

export const looseStones = drawnKind(world, { wgsl: `${planesWgsl()}\n${wgsl}` });

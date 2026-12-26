export * from './world';
import { standingMist as world } from './world';
import { drawnKind } from '../../engine/kind';
import wgsl from './mist.wgsl?raw';

export const standingMist = drawnKind(world, { wgsl });

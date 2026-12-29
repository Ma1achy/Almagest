export * from './world';
import { rockWall as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import wgsl from './draw.wgsl?raw';

export const rockWall = drawnKind(world, { wgsl });

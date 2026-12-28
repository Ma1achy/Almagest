export * from './world';
import { standingMist as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import wgsl from './draw.wgsl?raw';

export const standingMist = drawnKind(world, { wgsl });

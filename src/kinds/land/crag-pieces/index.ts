export * from './world';
import { laidThings as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import wgsl from './draw.wgsl?raw';

export const laidThings = drawnKind(world, { wgsl });

export * from './world';
import { laidBuilding as world } from './world';
import { drawnKind } from '../../engine/kind';
import wgsl from './house.wgsl?raw';

export const laidBuilding = drawnKind(world, { gloss: true, wgsl });

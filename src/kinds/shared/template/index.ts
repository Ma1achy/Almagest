export * from './world';
import { template as world } from './world';
import { drawnKind } from '../../../engine/run/things/kind';
import wgsl from './template.wgsl?raw';

export const template = drawnKind(world, { wgsl });

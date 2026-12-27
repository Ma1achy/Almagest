export * from './world';
import { rockPlace as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const rockPlace = drawnLaid(world);

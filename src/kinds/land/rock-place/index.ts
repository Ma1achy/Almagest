export * from './world';
import { rockPlace as world } from './world';
import { drawnLaid } from '../../shared/drawing/drawn-laid';

export const rockPlace = drawnLaid(world);

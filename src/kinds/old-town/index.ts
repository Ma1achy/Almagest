export * from './world';
import { oldTown as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const oldTown = drawnLaid(world);

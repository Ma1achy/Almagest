export * from './world';
import { placeThings as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const placeThings = drawnLaid(world);

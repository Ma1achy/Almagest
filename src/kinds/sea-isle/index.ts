export * from './world';
import { seaIsle as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const seaIsle = drawnLaid(world);

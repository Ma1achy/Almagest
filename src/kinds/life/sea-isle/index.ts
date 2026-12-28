export * from './world';
import { seaIsle as world } from './world';
import { drawnLaid } from '../../shared/drawing/drawn-laid';

export const seaIsle = drawnLaid(world);

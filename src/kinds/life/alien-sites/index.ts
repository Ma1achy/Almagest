export * from './world';
import { alienThings as world } from './world';
import { drawnLaid } from '../../shared/drawing/drawn-laid';

export const alienThings = drawnLaid(world);

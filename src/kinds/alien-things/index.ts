export * from './world';
import { alienThings as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const alienThings = drawnLaid(world);

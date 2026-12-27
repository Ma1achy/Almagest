export * from './world';
import { ossar as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const ossar = drawnLaid(world);

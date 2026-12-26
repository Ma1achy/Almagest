export * from './world';
import { smallLife as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const smallLife = drawnLaid(world);

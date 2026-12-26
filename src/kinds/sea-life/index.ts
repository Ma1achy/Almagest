export * from './world';
import { seaLife as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const seaLife = drawnLaid(world);

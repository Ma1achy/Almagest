export * from './world';
import { seaLife as world } from './world';
import { drawnLaid } from '../../shared/drawing/drawn-laid';

export const seaLife = drawnLaid(world);

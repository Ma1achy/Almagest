export * from './world';
import { smallLife as world } from './world';
import { drawnLaid } from '../../shared/drawing/drawn-laid';

export const smallLife = drawnLaid(world);

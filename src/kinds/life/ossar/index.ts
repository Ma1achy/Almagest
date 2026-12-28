export * from './world';
import { ossar as world } from './world';
import { drawnLaid } from '../../shared/drawing/drawn-laid';

export const ossar = drawnLaid(world);

export * from './world';
import { works as world } from './world';
import { drawnLaid } from '../../shared/drawing/drawn-laid';

export const works = drawnLaid(world);

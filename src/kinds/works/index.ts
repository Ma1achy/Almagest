export * from './world';
import { works as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const works = drawnLaid(world);

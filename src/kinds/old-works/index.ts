export * from './world';
import { oldWorks as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const oldWorks = drawnLaid(world);

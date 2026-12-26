export * from './world';
import { alienWild as world } from './world';
import { drawnLaid } from '../drawn-laid';

export const alienWild = drawnLaid(world);

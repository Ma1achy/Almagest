export * from './world';
import { alienWild as world } from './world';
import { drawnLaid } from '../../shared/drawing/drawn-laid';

export const alienWild = drawnLaid(world);

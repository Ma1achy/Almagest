export * from './world';
import { animal as world } from './world';
import { drawnAnimal } from '../../shared/drawing/drawn-animal';

export const animal = drawnAnimal(world);

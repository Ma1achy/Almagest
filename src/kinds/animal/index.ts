export * from './world';
import { animal as world } from './world';
import { drawnAnimal } from '../drawn-animal';

export const animal = drawnAnimal(world);

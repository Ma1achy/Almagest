export * from './world';
import { alienAnimal as world } from './world';
import { drawnAnimal } from '../../shared/drawing/drawn-animal';

export const alienAnimal = drawnAnimal(world);

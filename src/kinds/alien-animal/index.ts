export * from './world';
import { alienAnimal as world } from './world';
import { drawnAnimal } from '../drawn-animal';

export const alienAnimal = drawnAnimal(world);

import { openSeaClimate } from '../../../universe/systems/air/planet';
import { LEAF_OXYGEN } from '../../../universe/systems/air/oxygen';
import { canLift } from '../local-ground/isles';
import type { Planet } from './living/record';

export const wet = (p: Omit<Planet, 'seed'>) => !p.giant && p.water > 0 && openSeaClimate(p.warmth, p.pressure);
export const hasPlants = (p: Omit<Planet, 'seed'>): boolean => wet(p) && (p.gases.o2 ?? 0) > LEAF_OXYGEN;
export const liftOf = (p: Planet, field: number) => wet(p) && canLift(field, p.gravity) ? { floats: field } : {};

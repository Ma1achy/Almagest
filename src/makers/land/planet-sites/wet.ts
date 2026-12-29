import { log10 } from '../../../core/math/det';
import { LEAF_OXYGEN } from '../../../universe/systems/air/oxygen';
import { canLift } from '../local-ground/isles';
import type { Planet } from './living/record';

export const wet = (p: Planet) => !p.giant && p.water > 0 && p.pressure > 1000 && p.warmth > 235 && p.warmth < 372 + 28 * log10(p.pressure / 101325);
export const hasPlants = (p: Planet): boolean => wet(p) && (p.gases.o2 ?? 0) > LEAF_OXYGEN;
export const liftOf = (p: Planet, field: number) => wet(p) && canLift(field, p.gravity) ? { floats: field } : {};

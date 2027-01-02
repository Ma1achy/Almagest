import { seaStandsOpen } from '../../../universe/systems/air/climate/open-sea';
import { LEAF_OXYGEN } from '../../../universe/systems/air/oxygen';
import { canLift } from '../local-ground/isles';
import type { Planet } from './living/record';

type Watered = Omit<Planet, 'seed'>;
const open = new WeakMap<Watered, boolean>();
function opens(p: Watered): boolean {
  const had = open.get(p);
  if (had !== undefined) return had;
  const suns = p.sky?.suns ?? [], lightWm2 = suns.reduce((sum, sun) => sum + sun.fluxWm2, 0);
  const made = seaStandsOpen({ warmthK: p.warmth, pressurePa: p.pressure, spinS: p.day, tiltRad: p.tilt, locked: !!p.still, gases: p.gases,
    lightWm2: lightWm2 || (p.past?.light ?? 1) * 1361, starK: lightWm2 ? suns.reduce((sum, sun) => sum + sun.fluxWm2 * sun.teffK, 0) / lightWm2 : p.past?.star ?? 5772 });
  open.set(p, made);
  return made;
}
export const wet = (p: Watered) => !p.giant && p.water > 0 && opens(p);
export const holdsSea = (p: Pick<Planet, 'giant' | 'water'>): boolean => !p.giant && p.water > 0;
export const hasPlants = (p: Omit<Planet, 'seed'>): boolean => wet(p) && (p.gases.o2 ?? 0) > LEAF_OXYGEN;
export const liftOf = (p: Planet, field: number) => wet(p) && canLift(field, p.gravity) ? { floats: field } : {};

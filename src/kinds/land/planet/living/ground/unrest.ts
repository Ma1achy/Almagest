import type { QuakeMap, Volcano } from '../../../../../makers/shared/happenings/ground';
import type { Crust } from '../../../../../makers/land/planet-sites/living/crust';
import { VENT_ROW } from '../../../../../makers/land/planet-sites/living/crust';

// source: PRIOR: a vent of the last million years can erupt again; the ages are the maker's, in millions of years (makers/land/terrain-processes/geology/rust/src/plates.rs, Vent).
const STILL_HOT_MYR = 1;
export const quakeMapOf = (crust: Pick<Crust, 'n' | 'quakes'>): QuakeMap => ({ nodesAcross: crust.n, yearlyPer10000Km2: crust.quakes });
export function volcanoesOf({ vents }: Pick<Crust, 'vents'>): Volcano[] {
  const found: Volcano[] = [];
  for (let number = 0; number < vents.length / VENT_ROW; number++) { const [x, y, z, ageMyr] = vents.subarray(number * VENT_ROW, (number + 1) * VENT_ROW); if (ageMyr! <= STILL_HOT_MYR) found.push({ place: [x!, y!, z!], number }); }
  return found;
}

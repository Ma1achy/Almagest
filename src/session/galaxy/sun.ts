import type { StarAt } from '../../names/place/where';
import { SUN_POSITION } from '../../makers/cosmos/galaxy/catalogue/milky-way';
import { starSeed, type StarPlace } from '../../universe/address';
import { HOME_SYSTEM_STAR } from '../../universe/address/home';
import { laidSystem } from '../../universe/systems/laid';
import type { Vector3 } from '../../universe/systems/record';

export function theSun(galaxy: number): StarAt & { in: StarPlace; massSun: number } {
  const { mass, age, metals } = laidSystem('sol').spec;
  return { seed: starSeed(galaxy, HOME_SYSTEM_STAR), at: SUN_POSITION.map(Math.fround) as Vector3, light: 1, age, metals, in: HOME_SYSTEM_STAR, massSun: mass };
}

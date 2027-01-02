import type { Species } from '../../../../makers/life/flora/grow';
import { shoot, type Shoot } from '../../../../makers/life/flora/leaf';

export const SHOOT_VARIANTS = 4;

const bareSpecies = new WeakMap<Species, Species>();
export function foliageOf(species: Species, bare?: number): Species {
  if (!bare || species.evergreen || !species.shoot.extra) return species;
  let bareForm = bareSpecies.get(species);
  if (!bareForm) {
    bareForm = { ...species, shoot: { ...species.shoot, extra: undefined } };
    bareSpecies.set(species, bareForm);
  }
  return bareForm;
}

const variants = new WeakMap<Species, Shoot[]>();
export function shootsOf(species: Species): Shoot[] {
  let shoots = variants.get(species);
  if (!shoots) {
    shoots = Array.from({ length: SHOOT_VARIANTS }, (_, i) => shoot(species.shoot, species.leaf, 31 * i + 7));
    variants.set(species, shoots);
  }
  return shoots;
}

import { broken } from '../../../../../core/result';
import { MIN_STAR_MASS_SUNS } from '../../../../../universe/ages/stellar-track';
import { heaviestLivingMsun } from '../../laws/structure/structures';

interface WeightedStar {
  readonly massSun: number;
  readonly ageGyr: number;
}

export function stellarMasses(stars: readonly WeightedStar[], totalSun: number) {
  const low = MIN_STAR_MASS_SUNS;
  const top = stars.map(star => heaviestLivingMsun(star.ageGyr));
  const mass = stars.map((star, i) => Math.max(low, Math.min(top[i]!, star.massSun)));
  const sum = mass.reduce((a, b) => a + b, 0);
  if (totalSun < low * stars.length || totalSun > top.reduce((a, b) => a + b, 0)) {
    return broken('Choose a star count compatible with the living mass range.');
  }
  if (sum === totalSun) return mass;
  if (sum > totalSun) {
    const floor = low * stars.length;
    return mass.map(value => low + (value - low) * ((totalSun - floor) / (sum - floor)));
  }
  let left = totalSun;
  let open = mass.map((_, i) => i);
  while (open.length) {
    const ratio = left / open.reduce((total, i) => total + mass[i]!, 0);
    const free = open.filter(i => {
      if (mass[i]! * ratio <= top[i]!) return true;
      mass[i] = top[i]!;
      left -= top[i]!;
      return false;
    });
    if (free.length === open.length) {
      for (const i of free) mass[i] = mass[i]! * ratio;
      break;
    }
    open = free;
  }
  return mass;
}

import { exp } from '../../../core/math/det';
import { atomicMassU, totalMass } from '../../../universe/elements';
import { gravity, type Body } from '../../../universe/systems/record';
import { smooth } from '../terrain/noise';
import { LIQUID, boilP } from '../terrain/history/world';

// source: Wordsworth et al. 2021, A coupled model of episodic warming, oxidation and geochemical transitions on early Mars (arXiv 2103.06736), Mars loses the hydrogen of 3.6 m of water in a Gyr today, and the oxygen of that water stays and oxidises the ground.
// source: its equation 12, hydrogen leaves as fast as it rises through the air: by its share of the air and by the pull of the world
const MARS = { lostKgM2Gyr: 3600, warmthK: 210, airPa: 636, gravity: 3.71 };
const WATER_KG = .018, IRON_KG = .001 * atomicMassU.Fe;
// source: ESTIMATE, so deep have impacts turned over ground that nothing renews, and rock of 3,000 kg a cubic metre
const TURNED_M = 100, ROCK_KG_M3 = 3000;
// source: ESTIMATE, air of fewer kg over a square metre stops too little ultraviolet light to part its water, and carries no dust; rock with less iron shows no colour of it
const THIN_KG_M2 = 10, IRON_SHOWS = .02;

const vapourShare = (warmthK: number, airPa: number) => Math.min(1, boilP(LIQUID.water, warmthK) / airPa);
const MARS_VAPOUR = vapourShare(MARS.warmthK, MARS.airPa);

export function rustedIronShare({ mix, air, warmth, mass, radius }: Pick<Body, 'mix' | 'air' | 'warmth' | 'mass' | 'radius'>, groundGyr: number): number {
  const rock = mix && totalMass(mix.layers.crust);
  if (!mix || !rock || !(air > 0)) return 0;
  const pull = gravity({ mass, radius }), iron = mix.layers.crust.Fe / rock;
  const lostKgM2 = MARS.lostKgM2Gyr * groundGyr * vapourShare(warmth, air) / MARS_VAPOUR * pull / MARS.gravity;
  const hadKgM2 = mix.water * mass / (4 * Math.PI * radius ** 2), freeMol = 2 * (mix.gases.o2 ?? 0) * air / pull / .032;
  // source: two FeO and one O make one Fe2O3
  const needMol = .5 * iron * ROCK_KG_M3 * TURNED_M / IRON_KG, leftMol = Math.min(lostKgM2, hadKgM2) / WATER_KG + freeMol;
  return (1 - exp(-leftMol / Math.max(needMol, 1))) * smooth(0, IRON_SHOWS, iron) * (1 - exp(-air / pull / THIN_KG_M2));
}

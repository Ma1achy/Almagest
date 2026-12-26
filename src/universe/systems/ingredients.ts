import { pow } from '../det';
import { inventory } from '../elements';
import { radiusOf, solid } from './bodies';
import { type BirthDisc } from './birth-disc';
import { escapedShare } from './escape';
import { gather } from './gather';
import { Chance, clamp, S, ten } from './chance';
import { EARTH_KG, SUN_KG, type Body } from './record';

export type Sort = 'hot' | 'tight' | 'rocky' | 'icy' | 'giant';

// source: planet-discs-3 system.py envelope scaling before escape
function envelope(c: Chance, sort: Sort, j: number, massEarth: number) {
  const scatter = c.n(S.planet, j, 2);
  if (sort === 'icy') return massEarth > 2 ? clamp(.09 * pow(massEarth / 14, 1.1) * ten(.25 * scatter), 0, .4) : 0;
  if (sort === 'giant' || sort === 'hot') return 1 - clamp(.8 * pow(massEarth / 30, -1.1) * ten(.12 * scatter), .003, .85);
  return massEarth > 1.2 ? clamp(.0062 * pow(massEarth / 4, .4) * ten(.36 * scatter), .001, .15) : 0;
}

export function ingredients(c: Chance, sort: Sort, j: number, orbitAu: number, disc: BirthDisc, wet: number, massEarth: number) {
  const sample = gather(disc, orbitAu, sort, c, j, wet);
  // source: planet-discs-3 inner radius valley, host mass in suns and orbital period in days
  const hostSuns = disc.hostKg / SUN_KG, days = 365.25 * Math.sqrt(orbitAu ** 3 / hostSuns);
  const valley = .88 * 1.86 * pow(days / 10, -.1) * pow(hostSuns, .15) * ten(.03 * c.n(S.planet, j, 6));
  const captures = !sample.small || solid(massEarth, sample.iron, sample.water) > valley;
  const initialGas = captures ? Math.min(sample.vapour, envelope(c, sort, j, massEarth)) : 0;
  const parentKg = massEarth * EARTH_KG * (1 - initialGas) / sample.solids;
  return { ...sample, initialGas, parentKg };
}
export type Ingredients = ReturnType<typeof ingredients>;

export function retain(input: Ingredients, massEarth: number, fluxEarth: number, bareK: number, ageGyr: number) {
  const { sort, small, formedAu, delivered, iron, water, rock, co, initialGas, grains, gas: vapour } = input;
  const radiusEarth = radiusOf(massEarth, iron, water, initialGas, fluxEarth, bareK, ageGyr);
  const lost = Math.min(initialGas, escapedShare(massEarth, radiusEarth, fluxEarth, ageGyr));
  const gas = (initialGas - lost) / (1 - lost);
  const elements = inventory(e => grains[e] * (1 - gas) + vapour[e] * gas);
  const lostPerKg = inventory(e => vapour[e] * lost / (1 - lost));
  const gatheredPerKg = inventory(e => (grains[e] * (1 - initialGas) + vapour[e] * initialGas) / (1 - lost));
  return { sort, small, formedAu, delivered, iron, water, rock, co, gas, lost, elements, lostPerKg, gatheredPerKg };
}

export function planetChances(massSuns: number, metalsDex: number, often: number, disc: BirthDisc) {
  const m = massSuns, z = clamp(metalsDex, -1, .5);
  // source: make.plan, giant occurrence normalised to Fulton et al. 2021
  return {
    hot: .0055 * ten(1.7 * z) * Math.min(m, 1.2) * often,
    giant: clamp(.167 * pow(Math.min(m, 2), 1.1) * (m < 2 ? 1 : pow(m / 2, -1.5)) * ten(1.7 * z) * often, 0, .85),
    rocky: clamp(.8 * pow(m, -.6) * often, 0, .9),
    tight: (giantNearby: boolean) => clamp((m < 1.4 ? clamp(.29 * pow(m, -1.15), .05, .95) : .197 * pow(m / 1.4, -2.5))
      * ten(.35 * z) * (giantNearby ? 1.75 : .87) * often, 0, .95),
    icyMean: 1.1 * pow(clamp(m, .2, 1.5), .3) * ten(.3 * z) * often,
    icyFromAu: disc.waterLineAu,
  };
}

export function satelliteChances(p: Body) {
  const gas = p.make === 'giant' || p.make === 'neptune';
  return {
    disc: gas && p.mass > 8 * EARTH_KG && !p.locked,
    impact: !gas && !p.locked && p.mass > .02 * EARTH_KG ? .2 : 0,
    capture: !gas && !p.locked ? .3 : 0,
    rings: gas && p.warmth < 420,
    bright: .24,
  };
}

export class SystemBirth {
  companion?: number;
  readonly satellites = new Map<string, ReturnType<typeof satelliteChances>>();
  readonly tight = new Map<string, number>();
  readonly hosts = new Map<string, ReturnType<typeof planetChances>>();
}

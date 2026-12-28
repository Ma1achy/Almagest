import { pow, whole } from '../../../core/math/det';
export { retain } from '../air/retain';
import { solid } from '../bodies';
import { type BirthDisc } from '../orbits/birth-disc';
import { gather } from '../orbits/gather';
import { Chance, clamp, STREAM_IDS, ten } from '../chance';
import { EARTH_KG, SUN_KG, type Body } from '../record';

export type Sort = 'hot' | 'tight' | 'rocky' | 'icy' | 'giant';

// source: planet-discs-3 system.py envelope scaling before escape
function envelope(c: Chance, sort: Sort, j: number, massEarth: number) {
  const scatter = c.n(STREAM_IDS.planet, j, 2);
  if (sort === 'icy') return massEarth > 2 ? clamp(.09 * pow(massEarth / 14, 1.1) * ten(.25 * scatter), 0, .4) : 0;
  if (sort === 'giant' || sort === 'hot') return 1 - clamp(.8 * pow(massEarth / 30, -1.1) * ten(.12 * scatter), .003, .85);
  return massEarth > 1.2 ? clamp(.0062 * pow(massEarth / 4, .4) * ten(.36 * scatter), .001, .15) : 0;
}

export function ingredients(c: Chance, sort: Sort, j: number, orbitAu: number, disc: BirthDisc, wet: number, massEarth: number) {
  const sample = gather(disc, orbitAu, sort, c, j, wet);
  // source: planet-discs-3 inner radius valley, host mass in suns and orbital period in days
  const hostSuns = disc.hostKg / SUN_KG, days = 365.25 * Math.sqrt(whole(orbitAu, 3) / hostSuns);
  const valley = .88 * 1.86 * pow(days / 10, -.1) * pow(hostSuns, .15) * ten(.03 * c.n(STREAM_IDS.planet, j, 6));
  const offered = envelope(c, sort, j, massEarth);
  const captures = !sample.small || offered > 0 && solid(massEarth, sample.iron, sample.water) > valley;
  const initialGas = captures ? Math.min(sample.vapour, offered) : 0;
  const parentKg = massEarth * EARTH_KG * (1 - initialGas) / sample.solids;
  return { ...sample, initialGas, parentKg };
}
export type Ingredients = ReturnType<typeof ingredients>;

export function planetChances(massSuns: number, metalsDex: number, often: number, disc: BirthDisc, giants = 1) {
  const m = massSuns, z = clamp(metalsDex, -1, .5);
  // source: make.plan, giant occurrence normalised to Fulton et al. 2021
  return {
    hot: .0055 * ten(1.7 * z) * Math.min(m, 1.2) * (often * giants),
    giant: clamp(.167 * pow(Math.min(m, 2), 1.1) * (m < 2 ? 1 : pow(m / 2, -1.5)) * ten(1.7 * z) * (often * giants), 0, .85),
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

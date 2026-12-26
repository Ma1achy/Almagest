import { pow } from '../det';
import { solid } from './bodies';
import { Chance, clamp, S, ten } from './chance';
import { EARTH_KG, SUN_KG, type Body } from './record';

export type Sort = 'hot' | 'tight' | 'rocky' | 'icy' | 'giant';

export function ingredients(c: Chance, sort: Sort, j: number, massEarth: number, orbitAu: number, hostKg: number, wet: number) {
  const small = sort === 'tight' || sort === 'rocky';
  let iron = clamp(.32 * ten(.1 * c.n(S.planet, j, 0)) + (c.u(S.planet, j, 3) < .04 ? .25 : 0), .05, .75);
  let water = 0, gas = 0;
  if (small) {
    water = c.u(S.planet, j, 4) >= (sort === 'tight' ? .15 : .03) * wet
      ? .0003 * ten(.8 * c.n(S.planet, j, 1)) * wet : .05 + .4 * c.u(S.planet, j, 5);
    const hostSuns = hostKg / SUN_KG;
    const days = 365.25 * Math.sqrt(orbitAu * orbitAu * orbitAu / hostSuns);
    if (massEarth > 1.2 && solid(massEarth, iron, Math.min(water, .9 - iron)) >
      .88 * 1.86 * pow(days / 10, -.1) * pow(hostSuns, .15) * ten(.03 * c.n(S.planet, j, 6))) {
      gas = clamp(.0062 * pow(massEarth / 4, .4) * ten(.36 * c.n(S.planet, j, 2)), .001, .15);
    }
  } else if (sort === 'icy') {
    water = .35 + .3 * c.u(S.planet, j, 5);
    if (massEarth > 2) gas = clamp(.09 * pow(massEarth / 14, 1.1) * ten(.25 * c.n(S.planet, j, 2)), 0, .4);
  } else {
    water = .45;
    gas = 1 - clamp(.8 * pow(massEarth / 30, -1.1) * ten(.12 * c.n(S.planet, j, 2)), .003, .85);
  }
  if (!small) iron *= 1 - water;
  return { sort, small, iron, water: Math.min(water, .95 - iron), gas };
}

export function planetChances(massSuns: number, metalsDex: number, often: number) {
  const m = massSuns, z = clamp(metalsDex, -1, .5);
  // source: make.plan, giant occurrence normalised to Fulton et al. 2021
  return {
    hot: .0055 * ten(1.7 * z) * Math.min(m, 1.2) * often,
    giant: clamp(.167 * pow(Math.min(m, 2), 1.1) * (m < 2 ? 1 : pow(m / 2, -1.5)) * ten(1.7 * z) * often, 0, .85),
    rocky: clamp(.8 * pow(m, -.6) * often, 0, .9),
    tight: (giantNearby: boolean) => clamp((m < 1.4 ? clamp(.29 * pow(m, -1.15), .05, .95) : .197 * pow(m / 1.4, -2.5))
      * ten(.35 * z) * (giantNearby ? 1.75 : .87) * often, 0, .95),
    icyMean: 1.1 * pow(clamp(m, .2, 1.5), .3) * ten(.3 * z) * often,
    icyFromAu: 2.7 * pow(m, 1.2),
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
  readonly mix = new WeakMap<Body, ReturnType<typeof ingredients>>();
  readonly hosts = new Map<string, ReturnType<typeof planetChances>>();
}

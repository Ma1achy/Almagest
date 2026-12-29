/** What is worth going to from here: questions drawn by the universe's seed and by where one is, so that another place offers others and the same place the same. */
import { byName, draw } from '../core/chain';
import type { Look } from '../search/find';
import type { Sign } from './rows';

export interface Worth { name: string; /** What Find is asked. */ ask: string; sign: Sign }
const FAR = { kind: 'galaxy', form: { arms: 2, armStrength: .8, pitchDeg: 18, flocc: 0, bulge: .15, bulgeFlat: .8, bar: 0, barLen: 1, ring: 0, ringR: 1.2, dust: 0, tilt: 30 } } as const;
const STARS: readonly Worth[] = [
  { name: 'Ringed planet', ask: 'ringed planet', sign: { kind: 'giant', ring: true } }, { name: 'World with seas', ask: 'ocean world', sign: { kind: 'sea' } }, { name: 'Lava world', ask: 'lava world', sign: { kind: 'lava' } },
  { name: 'Planet of two suns', ask: 'planet with two suns', sign: { kind: 'rock' } }, { name: 'Ice moon', ask: 'ice moon', sign: { kind: 'ice' } }, { name: 'Hot giant', ask: 'hot giant', sign: { kind: 'giant' } },
  { name: 'Brightest star', ask: 'brightest star', sign: { kind: 'star', heat: 'blue star' } }, { name: 'Red giant', ask: 'red giant', sign: { kind: 'star', heat: 'giant star' } }, { name: 'White dwarf', ask: 'white dwarf', sign: { kind: 'star', heat: 'white star' } }, { name: 'Comet', ask: 'comet', sign: { kind: 'comet' } },
], GALAXIES: readonly Worth[] = [
  { name: 'Merging galaxies', ask: 'merging galaxy', sign: { kind: 'galaxy', form: { ...FAR.form, merging: true } } }, { name: 'Barred galaxy', ask: 'barred galaxy', sign: { kind: 'galaxy', form: { ...FAR.form, bar: .95 } } }, { name: 'Biggest galaxy', ask: 'biggest galaxy', sign: { kind: 'galaxy', form: { ...FAR.form, arms: 0, armStrength: 0, bulge: .95 } } },
];
/** Four at most, only of what can be found from here: things of stars where stars are at hand, galaxies where one has a place among them. */
export function worthSeeing(from: Look, universe: number): Worth[] {
  const here = byName(universe, 'place', JSON.stringify([from.galaxy, from.star?.seed ?? 0])), pick = (l: readonly Worth[], n: number, use: string) => l.map((w, i) => ({ w, d: draw(here, use, i) })).sort((a, b) => a.d - b.d).slice(0, n).map(x => x.w);
  return [...from.stars.length ? pick(STARS, 3, 'worth.stars') : [], ...from.place ? pick(GALAXIES, 1, 'worth.galaxies') : []];
}

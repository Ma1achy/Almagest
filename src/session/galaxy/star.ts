import * as det from '../../core/math/det';
import { lightOf } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/points';
import { unpackHalf2x16Bits } from '../../makers/cosmos/galaxy/presets/procedural/half';
import { starElements } from '../star-systems/elements';
import { atomsPerH } from '../../universe/elements';
import { solarPerH } from '../../universe/time/solar';
import { draw } from '../../core/random/chain';
import type { StarAt } from '../../names/place/where';
import { crowdAt } from '../../makers/cosmos/galaxy/scene/crowd';
import type { GalaxyStructureContext } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { Word } from '../../makers/cosmos/galaxy/types';
import { vtCellSize } from '../../universe/web/lattice';
import { DEAD, starPlace, starSeed, type StarPlace } from '../../universe/address';
import { redLight, starOf as stellarBody } from '../../universe/systems/bodies';
import { SUN_KG, SUN_M, type Vector3 } from '../../universe/systems/record';
import { theSun } from './sun';
import { isHomeStar } from '../../universe/address/home';
import { BORN, lone, remnant } from '../../universe/systems/stars/remnant';

type Gyr = number;
export interface HeldStar {
  at: Vector3;
  light: number;
  age: Gyr;
  metals: number;
  word: number;
  pixels: number;
  distance: number;
}

export { lightOf };
export function held(b: Float32Array, words: Uint32Array, o: number): HeldStar {
  const [logYears, metals] = unpackHalf2x16Bits(words[o + Word.spec01]!);
  return { at: [b[o]!, b[o + 1]!, b[o + 2]!], light: lightOf(b[o + Word.log_amp]!) * 1e6, age: Math.min(13.5, Math.max(1e-3, det.pow10((logYears - 9)))), metals: Math.min(.5, Math.max(-3, metals)), word: words[o + Word.seed_id]!, pixels: 0, distance: 0 };
}
export const catalogueAgeGyr = (ageGyr: number) => Number(ageGyr.toPrecision(6));
export const catalogueMassSun = (light: number, ageGyr: number) => stellarBody(light, ageGyr).mass;

export function starOf(galaxy: number, ctx: GalaxyStructureContext | null, s: Omit<HeldStar, 'pixels' | 'distance'>): StarAt & { in: StarPlace; massSun: number } {
  const place = starPlace(s.word, s.at);
  if (isHomeStar(place)) return theSun(galaxy);
  const crowd = ctx ? { crowd: crowdAt(ctx, s.at) } : {};
  const age = catalogueAgeGyr(s.age), elements = starElements(galaxy, ctx, place, s.at, age);
  const metals = elements ? det.log10(atomsPerH(elements, 'Fe') / solarPerH('Fe')) : s.metals;
  let massSun: number | undefined;
  const light = s.light;
  return {
    seed: starSeed(galaxy, place), at: s.at, light, age, metals: Number(metals.toPrecision(4)),
    ...elements && { elements }, ...crowd, in: place,
    get massSun() { return massSun ??= catalogueMassSun(light, age); },
  };
}

export const SINGLE_STAR_LEVEL = 6;
export function deadBeside(galaxy: number, s: Partial<StarAt> & Pick<StarAt, 'age' | 'metals'> & { in: StarPlace }, oldest = Infinity, ctx: GalaxyStructureContext | null = null): StarAt & { in: StarPlace; massSun: number } | null {
  const [level, x, y, z, n] = s.in; if (level < SINGLE_STAR_LEVEL || n >= DEAD) return null;
  const place: StarPlace = [level, x, y, z, n + DEAD], seed = starSeed(galaxy, place), age = s.age > 5 ? Math.min(s.age, oldest) : Number(Math.max(.05, Math.min(10, oldest) * draw(seed, 'star.time')).toPrecision(4)), { each, birth } = lone(age);
  if (draw(seed, 'star.gone') >= each) return null;
  const mass = birth(draw(seed, 'star.born')), born = BORN.find(m => m >= mass) ?? 150, wide = vtCellSize(level), crowd = s.crowd ?? 8;
  const at = [x, y, z].map((c, i) => Math.fround((c + draw(seed, 'star.at', i)) * wide)) as Vector3;
  const elements = starElements(galaxy, ctx, place, at, age);
  const metals = elements ? Number(det.log10(atomsPerH(elements, 'Fe') / solarPerH('Fe')).toPrecision(4)) : s.metals;
  const b = remnant(born, age, metals, draw(seed, 'star.left'));
  return { age, metals, ...elements && { elements }, crowd, seed, in: place, at, dead: born, massSun: b.mass / SUN_KG, light: b.temperature ? redLight(b.radius / SUN_M, b.temperature) : 0 };
}

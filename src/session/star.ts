import { starElements } from './star-elements';
import { atomsPerH } from '../universe/elements';
import { solarPerH } from '../universe/solar';
/** A star of a galaxy as its star field has it: its numbers, its address and seed, and the dead one beside it. Apart from the session, so that a worker can ask for the stars of galaxies nobody is in. */
import { draw } from '../core/chain';
import type { StarAt } from '../names/where';
import { crowdAt } from '../makers/galaxy/scene/crowd';
import type { GalaxyStructureContext } from '../makers/galaxy/subsystems/galaxy-field';
import { POINT_WORDS, PointWord, SOURCE_FLOATS, Word } from '../makers/galaxy/types';
import { vtCellSize } from '../universe/lattice';
import { DEAD, starPlace, starSeed, type StarPlace } from '../universe/address';
import { redLight } from '../universe/systems/bodies';
import { SUN_M, type V3 } from '../universe/systems/record';
import { BORN, lone, remnant } from '../universe/systems/remnant';

export interface HeldStar { at: V3; /** of the Sun's red light */ light: number; /** Gyr */ age: number; metals: number; word: number; pixels: number; distance: number }

const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023, s = h & 32768 ? -1 : 1; return s * (e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15)); };
export const lightOf = (a: number) => a <= -22 ? 0 : a > 20 ? a : Math.log1p(Math.exp(a));
export function heldBlock(block: Float32Array | Uint32Array) {
  const { buffer, byteOffset, length } = block;
  return block instanceof Uint32Array
    ? { values: new Float32Array(buffer, byteOffset, length), words: block, stride: POINT_WORDS, layout: PointWord }
    : { values: block, words: new Uint32Array(buffer, byteOffset, length), stride: SOURCE_FLOATS, layout: Word };
}

/** One star of a block of the star field. */
export function held(b: Float32Array, words: Uint32Array, o: number, layout: typeof Word | typeof PointWord = Word): HeldStar {
  const spec = words[o + layout.spec01]!;
  return { at: [b[o]!, b[o + 1]!, b[o + 2]!], light: lightOf(b[o + layout.log_amp]!) * 1e6, age: Math.min(13.5, Math.max(1e-3, 10 ** (half(spec & 65535) - 9))), metals: Math.min(.5, Math.max(-3, half(spec >>> 16))), word: words[o + layout.seed_id]!, pixels: 0, distance: 0 };
}
/** What a star of a galaxy is, as the star field hands it over: its address and seed, and what its place gives it. The page and the search both ask here. */
export function starOf(galaxy: number, ctx: GalaxyStructureContext | null, s: Omit<HeldStar, 'pixels' | 'distance'>): StarAt & { in: StarPlace } {
  const place = starPlace(s.word, s.at), crowd = ctx ? { crowd: crowdAt(ctx, s.at) } : {};
  const age = Number(s.age.toPrecision(6)), elements = starElements(galaxy, ctx, place, s.at, age);
  const metals = elements ? Math.log10(atomsPerH(elements, 'Fe') / solarPerH('Fe')) : s.metals;
  return { seed: starSeed(galaxy, place), at: s.at, light: s.light, age, metals: Number(metals.toPrecision(4)), ...elements && { elements }, ...crowd, in: place };
}

/** From this level on a star of the field stands for itself, not for many. */
const SINGLE = 6;
/**
 * The lone dead star that goes with a star of a cell, if there is one: somewhere in the same cell, as rich in metals. Its time is its own: that a disc bore stars evenly over ten billion years is OUR assumption, not a measurement; the star
 * field draws mostly young ones. Beside an old star all are old, and none is older than `oldest` (universe/common.ts oldestStar). How many there are follows from that age (systems/remnant.ts).
 */
export function deadBeside(galaxy: number, s: StarAt & { in: StarPlace }, oldest = Infinity, ctx: GalaxyStructureContext | null = null): StarAt & { in: StarPlace } | null {
  const [level, x, y, z, n] = s.in; if (level < SINGLE || n >= DEAD) return null;
  const place: StarPlace = [level, x, y, z, n + DEAD], seed = starSeed(galaxy, place), age = s.age > 5 ? Math.min(s.age, oldest) : Number(Math.max(.05, Math.min(10, oldest) * draw(seed, 'star.time')).toPrecision(4)), { each, birth } = lone(age);
  if (draw(seed, 'star.gone') >= each) return null;
  const mass = birth(draw(seed, 'star.born')), born = BORN.find(m => m >= mass) ?? 150, wide = vtCellSize(level), crowd = s.crowd ?? 8;
  const at = [x, y, z].map((c, i) => Math.fround((c + draw(seed, 'star.at', i)) * wide)) as V3;
  const elements = starElements(galaxy, ctx, place, at, age);
  const metals = elements ? Number(Math.log10(atomsPerH(elements, 'Fe') / solarPerH('Fe')).toPrecision(4)) : s.metals;
  const b = remnant(born, age, metals, draw(seed, 'star.left'));
  return { age, metals, ...elements && { elements }, crowd, seed, in: place, at, dead: born, light: b.temperature ? redLight(b.radius / SUN_M, b.temperature) : 0 };
}

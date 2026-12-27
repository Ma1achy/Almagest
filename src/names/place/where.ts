// What a name, a number or a search result points at. No second scheme: a galaxy is the catalogue's address (universe/interface.ts)
// or a built-in scene, a star is a point of the engine's star field with the seed its system is made from (session/star-systems/system.ts),
// a body is its id in that system's record (universe/systems/record.ts).
import { keyOf } from '../../universe/rows';
import type { Address } from '../../universe/interface';
import { isPlace, type StarPlace } from '../../universe/address/index';
import { BORN } from '../../universe/systems/stars/remnant';
import { SUN_M, type Body } from '../../universe/systems/record';
import type { StarKind } from '../../search/ask';

export type V3 = [number, number, number];
/** A scene that is no record of the catalogue: its id and its seed. */
export interface SceneAt { scene: string; seed: number }
export type GalaxyAt = Address | SceneAt;
/** A star of the galaxy: its number and place in the star field (scene units), and what its system is made from. */
export interface StarAt { elements?: import('../../universe/elements').Inventory; seed: number; at: V3; /** of the Sun's red light */ light: number; /** Gyr */ age: number; metals: number;
  /** How crowded it is there (universe/systems/record.ts). */ crowd?: number; /** Dead: the mass it was born with, suns. */ dead?: number; /** Its address in the galaxy: with it a number leads there from anywhere. */ in?: StarPlace }
export interface Where {
  galaxy: GalaxyAt; star?: StarAt;
  /** Id in the system's record: `A`, `A2`, `A2-c`. */ body?: string;
  /** A place on that body, degrees. */ point?: { lat: number; lon: number };
}
export const isAddress = (g: GalaxyAt): g is Address => 'cell' in g;
export const galaxyKey = (g: GalaxyAt) => isAddress(g) ? keyOf(g) : JSON.stringify([g.scene, g.seed]);
export const starKey = (s: Pick<StarAt, 'in' | 'seed' | 'at'>) => JSON.stringify(s.in ?? [s.seed, ...s.at]);
export const sameStar = (a: Where, b: Where) => !!a.star && !!b.star &&
  galaxyKey(a.galaxy) === galaxyKey(b.galaxy) && starKey(a.star) === starKey(b.star);
export const compareStars = (a: Parameters<typeof starKey>[0], b: Parameters<typeof starKey>[0]) => {
  const left = starKey(a), right = starKey(b);
  return left < right ? -1 : left > right ? 1 : 0;
};
export type WorldKind = 'lava world' | 'rock world' | 'cloud world' | 'ocean world' | 'ice world' | 'ice giant' | 'gas giant' | 'hot giant' | 'small world';
/** What one would call a body that is no star, comet or moon. */
export function worldKind(b: Pick<Body, 'kind' | 'make' | 'warmth'>): WorldKind {
  if (b.kind === 'dwarf') return 'small world';
  switch (b.make) {
    case 'giant': return b.warmth > 1000 ? 'hot giant' : 'gas giant';
    // Named for ices in the cold: a warm one is a ball of gas, and a hot one a hot giant.
    case 'neptune': return b.warmth > 1000 ? 'hot giant' : b.warmth > 200 ? 'gas giant' : 'ice giant';
    case 'sea': return 'ocean world';
    case 'ice': return 'ice world';
    case 'cloud': return 'cloud world';
    default: return b.warmth > 1000 ? 'lava world' : 'rock world';
  }
}
/** Kind of a star by its surface and size. */
export const starKind = (b: Pick<Body, 'temperature' | 'radius' | 'gone'>): StarKind => b.gone ? b.gone.kind : b.radius > 6 * SUN_M && b.temperature < 7000 ? 'giant star' : b.temperature < 3900 ? 'red dwarf' : b.temperature < 7300 ? 'sunlike star' : b.temperature < 10000 ? 'white star' : 'blue star';
/** Of `Spec.crowd`. */
export const isCrowd = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 32;
/** A star's place and numbers can be used: what comes from outside is not trusted. */
export const soundStar = (s: StarAt) => Number.isSafeInteger(s?.seed) && s.seed >= 0 && Array.isArray(s.at) && s.at.length === 3 && [...s.at, s.light, s.age, s.metals].every(Number.isFinite) && s.light > 0 && s.age > 0 && s.age <= 14 && Math.abs(s.metals) <= 4 && (s.crowd === undefined || isCrowd(s.crowd)) && (s.in === undefined || isPlace(s.in)) && (s.dead === undefined || BORN.includes(s.dead));

import { unhandled } from '../../core/result';
import { keyOf } from '../../universe/rows';
import type { Address } from '../../universe/interface';
import { isPlace, type GalaxyAt, type StarPlace } from '../../universe/address/index';
import { SUN_M, type Body } from '../../universe/systems/record';
import type { StarKind } from '../../search/ask';

export type Vector3 = [number, number, number];
type Gyr = number;
type Degrees = number;
export interface StarAt {
  elements?: import('../../universe/elements').Inventory;
  seed: number;
  at: Vector3;
  light: number;
  age: Gyr;
  metals: number;
  crowd?: number;
  dead?: number;
  in?: StarPlace;
}
export interface Where {
  galaxy: GalaxyAt;
  star?: StarAt;
  body?: string;
  point?: { lat: Degrees; lon: Degrees };
}
export const isAddress = (g: GalaxyAt): g is Address => 'cell' in g;
export const galaxyKey = (g: GalaxyAt) => isAddress(g) ? keyOf(g) : JSON.stringify([g.scene, g.seed]);
export type StarKeyInput = { readonly in: StarPlace } | Pick<StarAt, 'in' | 'seed' | 'at'>;
export const starKey = (s: StarKeyInput) => JSON.stringify(s.in ?? [(s as Pick<StarAt, 'seed' | 'at'>).seed, ...(s as Pick<StarAt, 'seed' | 'at'>).at]);
export const sameStar = (a: Where, b: Where) => !!a.star && !!b.star &&
  galaxyKey(a.galaxy) === galaxyKey(b.galaxy) && starKey(a.star) === starKey(b.star);
export const compareStars = (a: Parameters<typeof starKey>[0], b: Parameters<typeof starKey>[0]) => {
  const left = starKey(a), right = starKey(b);
  return left < right ? -1 : left > right ? 1 : 0;
};
export type WorldKind = 'lava world' | 'rock world' | 'cloud world' | 'ocean world' | 'ice world' | 'ice giant' | 'gas giant' | 'hot giant' | 'small world';
export function worldKind(b: Pick<Body, 'kind' | 'make' | 'warmth'>): WorldKind {
  if (b.kind === 'dwarf') return 'small world';
  switch (b.make) {
    case 'giant': return b.warmth > 1000 ? 'hot giant' : 'gas giant';
    case 'neptune': return b.warmth > 1000 ? 'hot giant' : b.warmth > 200 ? 'gas giant' : 'ice giant';
    case 'sea': return 'ocean world';
    case 'ice': return 'ice world';
    case 'cloud': return 'cloud world';
    case 'rock': case 'soot': case 'hole': case 'star': return b.warmth > 1000 ? 'lava world' : 'rock world';
    default: return unhandled(b.make);
  }
}
export const starKind = (b: Pick<Body, 'temperature' | 'radius' | 'gone'>): StarKind => b.gone ? b.gone.kind : b.radius > 6 * SUN_M && b.temperature < 7000 ? 'giant star' : b.temperature < 3900 ? 'red dwarf' : b.temperature < 7300 ? 'sunlike star' : b.temperature < 10000 ? 'white star' : 'blue star';
export const isCrowd = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 32;
export const soundStar = (s: StarAt) => Number.isSafeInteger(s?.seed) && s.seed >= 0 && Array.isArray(s.at) && s.at.length === 3 && [...s.at, s.light, s.age, s.metals].every(Number.isFinite) && s.light > 0 && s.age > 0 && s.age <= 14 && Math.abs(s.metals) <= 4 && (s.crowd === undefined || isCrowd(s.crowd)) && (s.in === undefined || isPlace(s.in)) && (s.dead === undefined || Number.isFinite(s.dead) && s.dead > 0 && s.dead <= 150);

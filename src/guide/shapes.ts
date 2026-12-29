/** A star system as the guide reads it: the shapes of cloud/names-and-search. Its made-up systems are left behind; ours.ts fills these from the star system record. */
import type { Name } from '../photometric/census/chance';

export type WorldKind = 'lava world' | 'rock world' | 'desert world' | 'ocean world' | 'steam world' | 'ice world' | 'gas dwarf' | 'ice giant' | 'gas giant' | 'hot giant';
export interface World {
  name: Name; kind: WorldKind; /** Earths. */ mass: number; radius: number;
  /** Mean at the surface, or at 1 bar; K. */ kelvin: number;
  /** Orbit: AU round the star, 1000 km round a planet. */ far: number;
  /** Share of the light sent back. */ bright: number;
  water: number; rings: boolean; moons: World[];
  /** Only with `imaginedLife`, `imaginedPeople`. */ life: boolean; people: boolean;
}
export interface Sun { mass: number; light: number; kelvin: number; /** AU from the first; 0 for the first. */ far: number; dead: boolean }
export interface System { suns: Sun[]; worlds: World[] }
export interface Imagined { life?: boolean; people?: boolean }
export const LANDMARKS = ['crater', 'range', 'peak', 'canyon', 'plain', 'sea', 'bay', 'island', 'dunes', 'ice field', 'storm', 'fire mountain'] as const;
export interface Landmark { kind: typeof LANDMARKS[number]; /** Degrees. */ lat: number; lon: number; /** km across. */ size: number }
/** What the guide asks of the names: the words of a world's people, or null where nobody speaks. */
export interface Home { people(w: World): { word(i: number): string | null } | null }

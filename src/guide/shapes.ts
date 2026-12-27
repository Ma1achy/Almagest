// source: cloud/names-and-search shapes
import type { Name } from '../universe/census/chance';

export type WorldKind = 'lava world' | 'rock world' | 'desert world' | 'ocean world' | 'steam world' | 'ice world' | 'gas dwarf' | 'ice giant' | 'gas giant' | 'hot giant';
export interface World {
  name: Name; kind: WorldKind;   mass: number; radius: number;
    kelvin: number;
  /** Orbit: AU round the star, 1000 km round a planet. */ far: number;
    bright: number;
  water: number; rings: boolean; moons: World[];
    life: boolean; people: boolean;
}
export interface Sun { mass: number; light: number; kelvin: number; /** AU from the first; 0 for the first. */ far: number; dead: boolean }
export interface System { suns: Sun[]; worlds: World[] }
export interface Imagined { life?: boolean; people?: boolean }
export const LANDMARKS = ['crater', 'range', 'peak', 'canyon', 'plain', 'sea', 'bay', 'island', 'dunes', 'ice field', 'storm', 'fire mountain'] as const;
export interface Landmark { kind: typeof LANDMARKS[number]; /** Degrees. */ lat: number; lon: number; /** km across. */ size: number }
export interface Home { people(w: World): { word(i: number): string | null } | null }

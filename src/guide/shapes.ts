// source: cloud/names-and-search shapes
import type { Name } from '../universe/census/chance';

type OrbitAuOrThousandKm = number;
type Au = number;
type Degrees = number;
type Kilometres = number;

export type WorldKind =
  | 'lava world' | 'rock world' | 'desert world' | 'ocean world' | 'steam world'
  | 'ice world' | 'gas dwarf' | 'ice giant' | 'gas giant' | 'hot giant';
export interface World {
  name: Name;
  kind: WorldKind;
  mass: number;
  radius: number;
  kelvin: number;
  far: OrbitAuOrThousandKm;
  bright: number;
  water: number;
  rings: boolean;
  moons: World[];
  life: boolean;
  people: boolean;
}
export interface Sun { mass: number; light: number; kelvin: number; far: Au; dead: boolean }
export interface System { suns: Sun[]; worlds: World[] }
export interface Imagined { life?: boolean; people?: boolean }
export const LANDMARKS = [
  'crater', 'range', 'peak', 'canyon', 'plain', 'sea', 'bay', 'island', 'dunes', 'ice field', 'storm', 'fire mountain',
] as const;
export interface Landmark { kind: typeof LANDMARKS[number]; lat: Degrees; lon: Degrees; size: Kilometres }
export interface Home { people(w: World): { word(i: number): string | null } | null }

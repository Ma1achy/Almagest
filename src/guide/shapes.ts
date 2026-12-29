// source: cloud/names-and-search shapes
import { gasConstantJMolK, solarLuminosityW, astronomicalUnitM } from '../core/physics/constants';
import { kepler3 } from '../core/physics/orbits/period';
import { EARTH_M, SUN_KG } from '../universe/systems/record';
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

export interface WorldState {
  readonly name: Name;
  readonly kind: WorldKind;
  readonly g: number;
  readonly radius: number;
  readonly air: number;
  readonly p: number;
  readonly o2: number;
  readonly t: number;
  readonly swing: number;
  readonly star: number;
  readonly flux: number;
  readonly locked: boolean;
  readonly day: number;
  readonly year: number;
  readonly tilt: number;
  readonly rain: number;
  readonly marsh: number;
  readonly wind: number;
  readonly sea: number;
  readonly fire: number;
  readonly age: number;
  readonly life: boolean;
  readonly people: boolean;
  readonly rings: boolean;
  readonly suns: number;
  readonly moons: number;
}

const GAS_KINDS = new Set<WorldKind>(['gas dwarf', 'ice giant', 'gas giant', 'hot giant']);
export const isSolidWorld = (state: Pick<WorldState, 'kind'>): boolean => !GAS_KINDS.has(state.kind);
export const givenWorldState = new WeakMap<World, WorldState>();

export function derivedWorldState(
  world: World,
  suns: readonly Sun[],
  ageGyr: number,
  moonOf?: { readonly days: number; readonly au: number },
): WorldState {
  const known = givenWorldState.get(world);
  if (known) return known;
  const main = suns[0]!;
  const au = moonOf?.au ?? world.far;
  const g = 9.80665 * world.mass / Math.max(1e-6, world.radius * world.radius);
  const year = kepler3(au * astronomicalUnitM, Math.max(0.05, main.mass) * SUN_KG) / 86400;
  const light = suns.filter(s => s.far < 1).reduce((sum, s) => sum + s.light, 0) || main.light;
  const solid = isSolidWorld(world);
  const t = world.kelvin - 273.15;
  const p = solid ? (world.water > 0 ? 1 : 0) : 1;
  return {
    name: world.name,
    kind: world.kind,
    g,
    radius: world.radius * EARTH_M / 1000,
    p,
    air: solid ? p * 1e5 * 0.029 / (gasConstantJMolK * Math.max(30, world.kelvin)) : 0,
    o2: 0,
    t,
    swing: 0,
    star: main.kelvin,
    flux: light * solarLuminosityW / (4 * Math.PI * (au * astronomicalUnitM) ** 2),
    locked: false,
    day: moonOf ? moonOf.days * 24 : 24,
    year,
    tilt: 0,
    rain: 0,
    marsh: 0,
    wind: 0,
    sea: solid && world.water > 0 && t > -38 && t < 100 ? world.water : 0,
    fire: 0,
    age: ageGyr,
    life: world.life,
    people: world.people,
    rings: world.rings,
    suns: suns.length,
    moons: world.moons.length,
  };
}


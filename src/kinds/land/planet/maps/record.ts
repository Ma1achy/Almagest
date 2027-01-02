import { broken } from '../../../../core/result';
import type { NumberRamp } from '../../../../makers/cosmos/galaxy/obs';
import type { Land } from '../../../../makers/land/planet-sites/land/ground/relief';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Globe } from '../../../../makers/land/planet-sites/living/globe';
import type { Planet } from '../../../../makers/land/planet-sites/living/record';
import type { Moment } from '../../../../universe/time/clock';
import type { KindName } from '../giants/kinds';
import type { MapWork } from '../giants/jobs/work';
import type { StarLook } from '../../../../makers/cosmos/magnetism/star/look';
import type { Ground } from './ground';
import type { Crust } from '../../../../makers/land/planet-sites/living/crust';

export type Scale =
  | { of: 'amount'; low: number; high: number; log?: true; ramp?: NumberRamp; steps?: number }
  | { of: 'signed'; most: number; steps?: number }
  | { of: 'shore'; low: number; high: number }
  | { of: 'kinds'; names: readonly string[]; colours?: readonly (readonly [number, number, number])[] }
  | { of: 'regions'; count: number; names?: readonly string[] };
export interface Course { from: Vector3; to: Vector3; value: number }
export interface Edge { from: Vector3; to: Vector3; kind: number }
export interface Spot { at: Vector3; kind: number; wide?: number; says?: string }
export const GROUPS = ['Ground', 'Below', 'Climate', 'Air', 'Water', 'Life', 'People', 'Body'] as const;
export type Group = typeof GROUPS[number];
export interface WorldMap {
  id: string; name: string; group: Group;
  unit: string;
  scale: Scale;
  read(d: Vector3, at?: number): number;
    way?(d: Vector3, at?: number): readonly [east: number, north: number];   fastest?: number;
    courses?(): Iterable<Course>;
    edges?: { names: readonly string[]; all(at?: number): Iterable<Edge> };
    spots?: { names: readonly string[]; all(at?: number): Iterable<Spot> };
    along?: { of: 'depth' | 'month' | 'age'; names: readonly string[]; first: number };
    history?: { readonly crust: Crust; readonly agesMyr: readonly number[]; read(d: Vector3, agoMyr: number): number };
    landAt?(d: Vector3, agoMyr: number): boolean;
    on?: 'ring';
    annulus?: { readonly innerM: number; readonly outerM: number; readonly axisymmetric?: true; read(radiusM: number, angleRad: number): number };
    says?(d: Vector3, at?: number): string | undefined;
}
export interface Known { planet?: Planet; land?: Land; radiusM: number; globe?: Globe; ground?: Ground; crust?: Crust;  icy?: boolean;
    star?: { look: StarLook; kelvin: number; time: Moment };
    gas?: { kind: KindName; map: MapWork };
  suns?: { now: readonly { to: Vector3; flux: number }[]; tilt: number; noonS?: number };
    shape?(d: Vector3): number }
export type MapMaker = (w: Known) => readonly WorldMap[];

const makers: MapMaker[] = [];
export function addMaps(m: MapMaker): void { if (!makers.includes(m)) makers.push(m); }
export function mapsOf(w: Known): WorldMap[] {
  const out: WorldMap[] = [], ids = new Set<string>();
  for (const m of makers) for (const x of m(w)) { if (ids.has(x.id)) broken(`Two maps are called ${x.id}`); ids.add(x.id); out.push(x); }
  return grouped(out);
}
export const grouped = (l: WorldMap[]) => l.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));

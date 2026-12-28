import { broken } from '../../../core/result';
import type { NumberRamp } from '../../../makers/galaxy/obs';
import type { Land } from '../../../makers/worlds/land/ground/relief';
import type { Vector3 } from '../../../core/light/sunlight';
import type { Globe } from '../../../makers/worlds/living/globe';
import type { Planet } from '../../../makers/worlds/living/record';
import type { Moment } from '../../../universe/time/clock';
import type { KindName } from '../giants/kinds';
import type { MapWork } from '../giants/jobs/work';
import type { StarLook } from '../../../makers/field/star/look';
import type { Ground } from './ground';

export type Scale = { of: 'amount'; low: number; high: number; log?: true; ramp?: NumberRamp;   steps?: number } | { of: 'signed'; most: number; steps?: number } | { of: 'shore'; low: number; high: number } | { of: 'kinds'; names: readonly string[]; /** Colours of their own, 0 to 1, where an order or a custom asks for them. */ colours?: readonly (readonly [number, number, number])[] } | { of: 'regions'; count: number; names?: readonly string[] };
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
    on?: 'ring';
    says?(d: Vector3, at?: number): string | undefined;
}
export interface Known { planet?: Planet; land?: Land; radiusM: number; globe?: Globe; ground?: Ground;   icy?: boolean;
    star?: { look: StarLook; kelvin: number; time: Moment };
    gas?: { kind: KindName; map: MapWork };
  /** Its suns now: ways to them on its own axes, and the light of each at its distance, W/m2; its tilt to its orbit, rad; seconds from noon to noon, absent where one face is always to its sun. */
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

/**
 * A map of a world, as a record: what it is called, in what unit, how its numbers become colours, and the number at a place. Whoever computes
 * something for a whole ball adds its maps with `addMaps`; the info view lists what there is (ui/maps-page.ts) and knows none of them by name.
 * A map only reads numbers that the engine already draws from. What is not computed for a world is not in its list.
 */
import type { NumberRamp } from '../../../engine/camera/observe/numbers/read';
import type { Land } from '../land/ground/relief';
import type { V3 } from '../../../core/light/sunlight';
import type { Globe } from '../living/globe';
import type { Planet } from '../living/record';
import type { Moment } from '../../../universe/time/clock';
import type { KindName } from '../giants/kinds';
import type { MapWork } from '../giants/jobs/work';
import type { StarLook } from '../../star/index';
import type { Ground } from './ground';

/** `amount`: more and more. `signed`: to both sides of nought, by the same steps. `shore`: heights about a sea, ten even steps from the deepest place up to the shore and ten from there to the highest. `regions`: which of many, such as plates or basins: each its own colour, and no order between them. `kinds`: one of these; a map of kinds reads their number in the list. */
export type Scale = { of: 'amount'; low: number; high: number; log?: true; ramp?: NumberRamp; /** Even; ten when absent. */ steps?: number } | { of: 'signed'; most: number; steps?: number } | { of: 'shore'; low: number; high: number } | { of: 'kinds'; names: readonly string[]; /** Colours of their own, 0 to 1, where an order or a custom asks for them. */ colours?: readonly (readonly [number, number, number])[] } | { of: 'regions'; count: number; names?: readonly string[] };
/** A line on a map, from place to place, with the number it stands for. */
export interface Course { from: V3; to: V3; value: number }
/** A line between two things, by its kind: where plates part, meet or slide. */
export interface Edge { from: V3; to: V3; kind: number }
/** A single place: a volcano, a storm, a town. `wide`: its radius as an angle, where its size counts: it is then drawn as a ring. */
export interface Spot { at: V3; kind: number; wide?: number; says?: string }
/** The groups of the list, in its order. */
export const GROUPS = ['Ground', 'Below', 'Climate', 'Air', 'Water', 'Life', 'People', 'Body'] as const;
export type Group = typeof GROUPS[number];
export interface WorldMap {
  id: string; name: string; group: Group;
  /** As it is written behind a number: `m`, `mm a year`. `K` is a warmth and is written in the visitor's own unit, and so are `m` and `m/s`. */
  unit: string;
  scale: Scale;
  /**
   * The number at a place: the way to it from the middle of the body, a unit vector on its own axes (north is +z), whatever its shape. A ring is read on its plane, in radii
   * of its body. `at`: which of `along`. NaN: there is none, such as a soil in the sea.
   */
  read(d: V3, at?: number): number;
  /** Which way it goes there, to the east and north, in the map's unit. */ way?(d: V3, at?: number): readonly [east: number, north: number]; /** The length of the longest arrow, where the scale does not say it. */ fastest?: number;
  /** Drawn as lines, over what `read` says between them. */ courses?(): Iterable<Course>;
  /** Lines by kind, over the colours. */ edges?: { names: readonly string[]; all(at?: number): Iterable<Edge> };
  /** Single places by kind, over the colours. */ spots?: { names: readonly string[]; all(at?: number): Iterable<Spot> };
  /** The same map at several depths, months or ages: their names, and the one it opens at. */ along?: { of: 'depth' | 'month' | 'age'; names: readonly string[]; first: number };
  /** Where it lies; on the ball when absent. */ on?: 'ring';
  /** Words in place of the number. */ says?(d: V3, at?: number): string | undefined;
}
/** What is known of a ball by the time its maps are asked for. */
export interface Known { planet?: Planet; land?: Land; radiusM: number; globe?: Globe; ground?: Ground; /** Its crust is ice, which the soils of a dry world do not know. */ icy?: boolean;
  /** Of a star. */ star?: { look: StarLook; kelvin: number; time: Moment };
  /** The weather map of a ball of gas (kinds/planet/giants/jobs/work.ts), and which kind it is. */ gas?: { kind: KindName; map: MapWork };
  /** Its suns now: ways to them on its own axes, and the light of each at its distance, W/m2; its tilt to its orbit, rad; seconds from noon to noon, absent where one face is always to its sun. */
  suns?: { now: readonly { to: V3; flux: number }[]; tilt: number; noonS?: number };
  /** Of a body that is not round: m from its middle to its outermost ground that way. */ shape?(d: V3): number }
export type MapMaker = (w: Known) => readonly WorldMap[];

const makers: MapMaker[] = [];
/** Adds the maps of one part of the engine. They stand in the list in the order in which the parts came. */
export function addMaps(m: MapMaker): void { if (!makers.includes(m)) makers.push(m); }
export function mapsOf(w: Known): WorldMap[] {
  const out: WorldMap[] = [], ids = new Set<string>();
  for (const m of makers) for (const x of m(w)) { if (ids.has(x.id)) throw new Error(`Two maps are called ${x.id}`); ids.add(x.id); out.push(x); }
  return grouped(out);
}
/** By group; within one, in the order in which they came. */
export const grouped = (l: WorldMap[]) => l.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));

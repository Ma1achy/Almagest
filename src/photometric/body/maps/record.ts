/**
 * A map of a world, as a record: what it is called, in what unit, how its numbers become colours, and the number at a place. Whoever computes
 * something for a whole ball adds its maps with `addMaps`; the info view lists what there is (ui/maps-page.ts) and knows none of them by name.
 * A map only reads numbers that the engine already draws from. What is not computed for a world is not in its list.
 */
import type { NumberRamp } from '../../observe/numbers';
import type { Land } from '../land/relief';
import type { V3 } from '../light';
import type { Globe } from '../living/globe';
import type { Planet } from '../living/record';
import type { Ground } from './ground';

/** `amount`: more and more. `signed`: to both sides of nought, by the same steps. `shore`: heights about a sea, ten even steps from the deepest place up to the shore and ten from there to the highest. `kinds`: one of these; a map of kinds reads their number in the list. */
export type Scale = { of: 'amount'; low: number; high: number; log?: true; ramp?: NumberRamp; /** Even; ten when absent. */ steps?: number } | { of: 'signed'; most: number; steps?: number } | { of: 'shore'; low: number; high: number } | { of: 'kinds'; names: readonly string[] };
/** A line on a map, from place to place, with the number it stands for. */
export interface Course { from: V3; to: V3; value: number }
export interface WorldMap {
  id: string; name: string;
  /** As it is written behind a number: `m`, `mm a year`. `K` is a warmth and is written in the visitor's own unit, and so are `m` and `m/s`. */
  unit: string;
  scale: Scale;
  /** The number at a place, a unit vector in the ground's own axes (north is +z). NaN: there is none, such as a soil in the sea. */
  read(d: V3): number;
  /** Which way it goes there, to the east and north, in the map's unit. */ way?(d: V3): readonly [east: number, north: number];
  /** Drawn as lines, over what `read` says between them. */ courses?(): Iterable<Course>;
  /** Words in place of the number. */ says?(d: V3): string | undefined;
}
/** What is known of a ball by the time its maps are asked for. */
export interface Known { planet?: Planet; land?: Land; radiusM: number; globe?: Globe; ground?: Ground; /** Its crust is ice, which the soils of a dry world do not know. */ icy?: boolean }
export type MapMaker = (w: Known) => readonly WorldMap[];

const makers: MapMaker[] = [];
/** Adds the maps of one part of the engine. They stand in the list in the order in which the parts came. */
export function addMaps(m: MapMaker): void { if (!makers.includes(m)) makers.push(m); }
export function mapsOf(w: Known): WorldMap[] {
  const out: WorldMap[] = [], ids = new Set<string>();
  for (const m of makers) for (const x of m(w)) { if (ids.has(x.id)) throw new Error(`Two maps are called ${x.id}`); ids.add(x.id); out.push(x); }
  return out;
}

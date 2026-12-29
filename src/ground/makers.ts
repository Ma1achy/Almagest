/** All that can make a piece of land to be put into a world, behind the same few questions: the stony places of the wasm (core.ts), those where things grow (src/flora/sites), and the old alien places (src/alien). */
import { alienGround, alienReach } from '../alien/ground';
import { ALIENS, alienHere, type AlienId } from '../alien/places';
import { ofTown, townHere } from '../flora/old/town';
import { LIVING, LIVING_REACH, isWork, livingPlace, type LivingId } from '../flora/sites/all';
import { BED, GROUND, MAKERS as STONY, REACH, WIDE, aboutPlace, baseAt, bedAt, groundAt, groundHere, isRiver, levelAt, type Maker as StonyId } from './core';

export type Maker = StonyId | LivingId | AlienId;
export const MAKERS: readonly Maker[] = [...STONY, ...LIVING, ...ALIENS];
export const isAlien = (m: Maker): m is AlienId => (ALIENS as readonly string[]).includes(m);
export const isLiving = (m: Maker): m is LivingId => isWork(m) || (LIVING as readonly string[]).includes(m);
/** Also the ground that lies all over a dry world. */
export const isStony = (m: Maker): m is StonyId => (STONY as readonly string[]).includes(m) || (WIDE as readonly string[]).includes(m);
export const reachOf = (m: Maker): number => isLiving(m) ? LIVING_REACH : isAlien(m) ? alienReach(m) : REACH[m]!;
/** Whether it can be asked now; if not it is sent for. */
export const makerHere = (m: Maker, onHere?: () => void): boolean => isLiving(m) ? !ofTown(m) || townHere(onHere) : (isAlien(m) ? alienHere(m, onHere) : groundHere(onHere, m));
export const viewOf = (m: Maker): { eye: readonly number[]; look: readonly number[]; fov: number } => isLiving(m) ? livingPlace(m).view : isAlien(m) ? alienGround(m).view : aboutPlace(m);
/** Of the water over points x, y, m; null: the place has none anywhere. */
export function deepAt(m: Maker, points: ArrayLike<number>): Float32Array | null {
  if (isAlien(m)) { const g = alienGround(m); return Float32Array.from({ length: points.length / 2 }, (_, i) => { const x = points[2 * i]!, y = points[2 * i + 1]!, w = g.water(x, y, 0.5); return w === null ? 0 : Math.max(0, w - g.bed(x, y, 0.5)); }); }
  if (isRiver(m)) { const l = levelAt(m, points); return baseAt(m, points).map((z, i) => Math.max(0, l[i]! - z)); }
  if (!isLiving(m)) { const { water } = aboutPlace(m); return water === null ? null : baseAt(m, points).map(z => Math.max(0, water - z)); }
  const p = livingPlace(m);
  return Float32Array.from({ length: points.length / 2 }, (_, i) => p.deep(points[2 * i]!, points[2 * i + 1]!));
}
/** Broad height at points x, y, m: over water that of the water. */
export function broadAt(m: Maker, points: ArrayLike<number>): Float32Array {
  if (isAlien(m)) { const g = alienGround(m); return Float32Array.from({ length: points.length / 2 }, (_, i) => { const x = points[2 * i]!, y = points[2 * i + 1]!, z = g.bed(x, y, 2), w = g.water(x, y, 2); return w === null ? z : Math.max(z, w); }); }
  if (isRiver(m)) { const l = levelAt(m, points); return baseAt(m, points).map((z, i) => Math.max(z, l[i]!)); }
  if (!isLiving(m)) { const { water } = aboutPlace(m), z = baseAt(m, points); return water === null ? z : z.map(x => Math.max(x, water)); }
  const p = livingPlace(m);
  return Float32Array.from({ length: points.length / 2 }, (_, i) => p.base(points[2 * i]!, points[2 * i + 1]!));
}
/** Height, three colours and what it is at points x, y: GROUND numbers each (core.ts), as samples `sample` m wide show it. */
export function fullAt(m: Maker, points: ArrayLike<number>, sample: number): Float32Array {
  if (isAlien(m)) {
    const g = alienGround(m), out = new Float32Array(points.length / 2 * GROUND), e = Math.max(0.05, sample);
    for (let i = 0; i < points.length / 2; i++) { const x = points[2 * i]!, y = points[2 * i + 1]!, z = g.bed(x, y, sample); out.set([z, ...g.colour(x, y, z, (g.bed(x + e, y, sample) - g.bed(x - e, y, sample)) / (2 * e), (g.bed(x, y + e, sample) - g.bed(x, y - e, sample)) / (2 * e), sample), 0.95], i * GROUND); }
    return out;
  }
  // Its water is in it: `way` counts nothing here, and the two numbers after it say how deep the water is and what share of the sample it takes (waterOf).
  if (isRiver(m)) { const b = bedAt(m, points, sample), out = new Float32Array(points.length / 2 * GROUND); for (let i = 0; i < points.length / 2; i++) { const q = i * BED; out.set([b[q]!, b[q + 1]!, b[q + 2]!, b[q + 3]!, 0.95, 0, b[q + 4]!, b[q + 5]!], i * GROUND); } return out; }
  if (!isLiving(m)) return groundAt(m, points, sample);
  const p = livingPlace(m), out = new Float32Array(points.length / 2 * GROUND);
  for (let i = 0; i < points.length / 2; i++) { const g = p.ground(points[2 * i]!, points[2 * i + 1]!, sample); out.set([g.z, ...g.sent, 0.95], i * GROUND); }
  return out;
}

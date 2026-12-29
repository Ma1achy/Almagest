/** All that can make a piece of land to be put into a world, behind the same few questions: the stony places of the wasm (core.ts), those where things grow (src/flora/sites), the old alien places (src/alien), and wood floors with fungi (src/flora/fungi). */
import { alienGround, alienReach } from '../alien/ground';
import { ALIENS, alienHere, type AlienId } from '../alien/places';
import { FUNGI_IDS, FUNGI_REACH, type FungiId, fungiGround, fungiHere, fungiView } from '../flora/fungi';
import { ofTown, townHere } from '../flora/old/town';
import { SMALL_FLOOR, SMALL_IDS, SMALL_REACH, type SmallId, isSmall } from '../fauna/small/pictures';
import { smooth } from '../flora/kit';
import { LIVING, LIVING_REACH, grownAt, isWork, livingPlace, type LivingId } from '../flora/sites/all';
import { CROWNS_M } from '../flora/sites/places';
import { BED, GROUND, MAKERS as STONY, REACH, WIDE, aboutPlace, baseAt, bedAt, groundAt, groundHere, isRiver, levelAt, LOADS, type Maker as StonyId } from './core';
import { keptOf } from './kept';
import { type LandName, nicheHere } from './niches';

export type Maker = StonyId | LivingId | AlienId | FungiId | SmallId;
export const MAKERS: readonly Maker[] = [...STONY, ...LIVING, ...ALIENS, ...FUNGI_IDS, ...SMALL_IDS];
export const isFungi = (m: Maker): m is FungiId => (FUNGI_IDS as readonly string[]).includes(m);
export const isAlien = (m: Maker): m is AlienId => (ALIENS as readonly string[]).includes(m);
export const isLiving = (m: Maker): m is LivingId => isWork(m) || (LIVING as readonly string[]).includes(m);
/** Also the ground that lies all over a dry world. */
export const isStony = (m: Maker): m is StonyId => (STONY as readonly string[]).includes(m) || (WIDE as readonly string[]).includes(m) || (LOADS as readonly string[]).includes(m);
/** So far lies open sea before the beach of the stacks, m: past the horizon of one who stands there. */
const SEA_REACH = 9000;
export const reachOf = (m: Maker): number => isSmall(m) ? SMALL_REACH : isLiving(m) ? m === 'l-stacks' ? SEA_REACH : LIVING_REACH : isFungi(m) ? FUNGI_REACH : isAlien(m) ? alienReach(m) : REACH[m]!;
/** Whether it can be asked now; if not it is sent for. */
export const makerHere = (m: Maker, onHere?: () => void): boolean => isSmall(m) || (isFungi(m) ? fungiHere(m, onHere) : isLiving(m) ? m.startsWith('n-') ? nicheHere(m.slice(2) as LandName, onHere) : !ofTown(m) || townHere(onHere) : isAlien(m) ? alienHere(m, onHere) : groundHere(onHere, m));
/** When it can be asked. */
export const makerSoon = (m: Maker): Promise<void> => new Promise(done => { if (makerHere(m, done)) done(); });
export const viewOf = (m: Maker): { eye: readonly number[]; look: readonly number[]; fov: number } => isSmall(m) ? keptOf(m) : isLiving(m) ? livingPlace(m).view : isFungi(m) ? fungiView(m) : isAlien(m) ? alienGround(m).view : aboutPlace(m);
/** Of the water over points x, y, m; null: the place has none anywhere. */
export function deepAt(m: Maker, points: ArrayLike<number>): Float32Array | null {
  if (isFungi(m) || isSmall(m)) return null;
  if (isAlien(m)) { const g = alienGround(m); return Float32Array.from({ length: points.length / 2 }, (_, i) => { const x = points[2 * i]!, y = points[2 * i + 1]!, w = g.water(x, y, 0.5); return w === null ? 0 : Math.max(0, w - g.bed(x, y, 0.5)); }); }
  if (isRiver(m)) { const l = levelAt(m, points); return baseAt(m, points).map((z, i) => Math.max(0, l[i]! - z)); }
  if (!isLiving(m)) { const { water } = aboutPlace(m); return water === null ? null : baseAt(m, points).map(z => Math.max(0, water - z)); }
  const p = livingPlace(m);
  return Float32Array.from({ length: points.length / 2 }, (_, i) => p.deep(points[2 * i]!, points[2 * i + 1]!));
}
/** Broad height at points x, y, m: over water that of the water. */
export function broadAt(m: Maker, points: ArrayLike<number>): Float32Array {
  if (isSmall(m)) return new Float32Array(points.length / 2).fill(SMALL_FLOOR.z);
  if (isFungi(m)) { const g = fungiGround(m, points); return Float32Array.from({ length: points.length / 2 }, (_, i) => g[4 * i]!); }
  if (isAlien(m)) { const g = alienGround(m); return Float32Array.from({ length: points.length / 2 }, (_, i) => { const x = points[2 * i]!, y = points[2 * i + 1]!, z = g.bed(x, y, 2), w = g.water(x, y, 2); return w === null ? z : Math.max(z, w); }); }
  if (isRiver(m)) { const l = levelAt(m, points); return baseAt(m, points).map((z, i) => Math.max(z, l[i]!)); }
  if (!isLiving(m)) { const { water } = aboutPlace(m), z = baseAt(m, points); return water === null ? z : z.map(x => Math.max(x, water)); }
  const p = livingPlace(m);
  return Float32Array.from({ length: points.length / 2 }, (_, i) => p.base(points[2 * i]!, points[2 * i + 1]!));
}
/** Share of the sky that trees hide from the ground at points x, y, m, by its maker's own rule; null: nothing grows there that could. Seen in wide samples the crowns are a colour of the ground itself, and hide nothing. */
export function hiddenAt(m: Maker, points: ArrayLike<number>, sample: number): Float32Array | null {
  const near = 1 - smooth(...CROWNS_M, sample), p = near > 0 ? grownAt(m) : null; if (!p?.open) return null;
  return Float32Array.from({ length: points.length / 2 }, (_, i) => near * (1 - Math.min(1, Math.max(0, p.open!(points[2 * i]!, points[2 * i + 1]!)))));
}
/** Height, three colours and what it is at points x, y: GROUND numbers each (core.ts), as samples `sample` m wide show it. */
export function fullAt(m: Maker, points: ArrayLike<number>, sample: number): Float32Array {
  if (isSmall(m)) { const out = new Float32Array(points.length / 2 * GROUND); for (let i = 0; i < points.length / 2; i++) out.set([SMALL_FLOOR.z, ...SMALL_FLOOR.sent, 0.95], i * GROUND); return out; }
  if (isFungi(m)) { const g = fungiGround(m, points), out = new Float32Array(points.length / 2 * GROUND); for (let i = 0; i < points.length / 2; i++) out.set([g[4 * i]!, g[4 * i + 1]!, g[4 * i + 2]!, g[4 * i + 3]!, 0.95], i * GROUND); return out; }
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

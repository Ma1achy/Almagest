/** All that can make a piece of land to be put into a world, behind the same few questions: the stony places of the wasm (core.ts), and those where things grow (src/flora/sites). */
import { LIVING, LIVING_REACH, livingPlace, type LivingId } from '../flora/sites/all';
import { GROUND, MAKERS as STONY, REACH, aboutPlace, baseAt, groundAt, groundHere, type Maker as StonyId } from './core';

export type Maker = StonyId | LivingId;
export const MAKERS: readonly Maker[] = [...STONY, ...LIVING];
export const isLiving = (m: Maker): m is LivingId => (LIVING as readonly string[]).includes(m);
export const reachOf = (m: Maker): number => isLiving(m) ? LIVING_REACH : REACH[m]!;
/** Whether it can be asked now; if not it is sent for. */
export const makerHere = (m: Maker, onHere?: () => void): boolean => isLiving(m) || groundHere(onHere, m);
export const viewOf = (m: Maker): { eye: readonly number[]; look: readonly number[]; fov: number } => isLiving(m) ? livingPlace(m).view : aboutPlace(m);
/** Of the water over points x, y, m; null: the place has none anywhere. */
export function deepAt(m: Maker, points: ArrayLike<number>): Float32Array | null {
  if (!isLiving(m)) { const { water } = aboutPlace(m); return water === null ? null : baseAt(m, points).map(z => Math.max(0, water - z)); }
  const p = livingPlace(m);
  return Float32Array.from({ length: points.length / 2 }, (_, i) => p.deep(points[2 * i]!, points[2 * i + 1]!));
}
/** Broad height at points x, y, m: over water that of the water. */
export function broadAt(m: Maker, points: ArrayLike<number>): Float32Array {
  if (!isLiving(m)) { const { water } = aboutPlace(m), z = baseAt(m, points); return water === null ? z : z.map(x => Math.max(x, water)); }
  const p = livingPlace(m);
  return Float32Array.from({ length: points.length / 2 }, (_, i) => p.base(points[2 * i]!, points[2 * i + 1]!));
}
/** Height, three colours and what it is at points x, y: GROUND numbers each (core.ts), as samples `sample` m wide show it. */
export function fullAt(m: Maker, points: ArrayLike<number>, sample: number): Float32Array {
  if (!isLiving(m)) return groundAt(m, points, sample);
  const p = livingPlace(m), out = new Float32Array(points.length / 2 * GROUND);
  for (let i = 0; i < points.length / 2; i++) { const g = p.ground(points[2 * i]!, points[2 * i + 1]!, sample); out.set([g.z, ...g.sent, 0.95], i * GROUND); }
  return out;
}

import { alienGround, alienReach } from '../../life/alien/sites/ground';
import { ALIENS, alienHere, type AlienId } from '../../life/alien/sites';
import { FUNGI_IDS, FUNGI_REACH, type FungiId, fungiGround, fungiHere, fungiView } from '../../life/flora/fungi';
import { ofTown, townHere } from '../../life/flora/forest/town';
import { SMALL_FLOOR, SMALL_IDS, SMALL_REACH, type SmallId, isSmall } from '../../life/fauna/small/pictures';
import { smooth } from '../../life/flora/kit';
import { LIVING, LIVING_REACH, farOf, grownAt, isWork, livingPlace, type LivingId } from '../../life/flora/sites/all';
import { CROWNS_M } from '../../life/flora/sites/places';
import {
  BED, GROUND, MAKERS as STONY, REACH, WIDE, aboutPlace, baseAt, bedAt,
  dryOrLevel, groundAt, groundHere, isRiver, levelAt, LOADS, type Maker as StonyId,
} from './core';
import { alienGlobe, globeLevel } from '../../life/alien/sites/globe';
import { holdMakers } from '../planet-sites/made/designed';
import { recordedPlace } from './kept';
import { type LandName, nicheHere } from './niches';

export type Maker = StonyId | LivingId | AlienId | FungiId | SmallId;
export const MAKERS: readonly Maker[] = [...STONY, ...LIVING, ...ALIENS, ...FUNGI_IDS, ...SMALL_IDS];
export const isFungi = (m: Maker): m is FungiId => (FUNGI_IDS as readonly string[]).includes(m);
export const isAlien = (m: Maker): m is AlienId => (ALIENS as readonly string[]).includes(m);
export const isLiving = (m: Maker): m is LivingId => isWork(m) || (LIVING as readonly string[]).includes(m);
export const isStony = (m: Maker): m is StonyId =>
  (STONY as readonly string[]).includes(m) || (WIDE as readonly string[]).includes(m) || (LOADS as readonly string[]).includes(m);

export const reachOf = (m: Maker): number =>
  isSmall(m)
    ? SMALL_REACH
    : isLiving(m)
      ? farOf(m) ?? LIVING_REACH
      : isFungi(m)
        ? FUNGI_REACH
        : isAlien(m)
          ? alienReach(m)
          : REACH[m]!;

export const makerHere = (m: Maker, onHere?: () => void): boolean =>
  isSmall(m) || (
    isFungi(m)
      ? fungiHere(m, onHere)
      : isLiving(m)
        ? m.startsWith('n-')
          ? nicheHere(m.slice(2) as LandName, onHere)
          : !ofTown(m) || townHere(onHere)
        : isAlien(m)
          ? alienHere(m, onHere)
          : groundHere(onHere, m)
  );

export const makerSoon = (m: Maker): Promise<void> =>
  new Promise(done => { if (makerHere(m, done)) done(); });

export const viewOf = (m: Maker): { eye: readonly number[]; look: readonly number[]; fov: number } =>
  isSmall(m)
    ? recordedPlace(m)
    : isLiving(m)
      ? livingPlace(m).view
      : isFungi(m)
        ? fungiView(m)
        : isAlien(m)
          ? alienGround(m).view
          : aboutPlace(m);

export function deepAt(m: Maker, points: ArrayLike<number>): Float32Array | null {
  if (isFungi(m) || isSmall(m)) return null;
  if (isAlien(m)) {
    const g = alienGround(m);
    return Float32Array.from({ length: points.length / 2 }, (_, i) => {
      const x = points[2 * i]!;
      const y = points[2 * i + 1]!;
      const w = g.water(x, y, 0.5);
      return w === null ? 0 : Math.max(0, w - g.bed(x, y, 0.5));
    });
  }
  if (isRiver(m)) {
    const l = levelAt(m, points);
    return baseAt(m, points).map((z, i) => Math.max(0, l[i]! - z));
  }
  if (!isLiving(m)) {
    const { water } = aboutPlace(m);
    return water === null ? null : baseAt(m, points).map(z => Math.max(0, water - z));
  }
  const p = livingPlace(m);
  return Float32Array.from({ length: points.length / 2 }, (_, i) => p.deep(points[2 * i]!, points[2 * i + 1]!));
}

export function broadAt(m: Maker, points: ArrayLike<number>): Float32Array {
  if (isSmall(m)) return new Float32Array(points.length / 2).fill(SMALL_FLOOR.z);
  if (isFungi(m)) {
    const g = fungiGround(m, points);
    return Float32Array.from({ length: points.length / 2 }, (_, i) => g[4 * i]!);
  }
  if (isAlien(m)) {
    const g = alienGround(m);
    return Float32Array.from({ length: points.length / 2 }, (_, i) => {
      const x = points[2 * i]!;
      const y = points[2 * i + 1]!;
      const z = g.bed(x, y, 2);
      const w = g.water(x, y, 2);
      return w === null ? z : Math.max(z, w);
    });
  }
  if (isRiver(m)) {
    const l = levelAt(m, points);
    return baseAt(m, points).map((z, i) => Math.max(z, l[i]!));
  }
  if (!isLiving(m)) return dryOrLevel(m, points);
  const p = livingPlace(m);
  return Float32Array.from({ length: points.length / 2 }, (_, i) => p.base(points[2 * i]!, points[2 * i + 1]!));
}

export function hiddenAt(m: Maker, points: ArrayLike<number>, sample: number): Float32Array | null {
  const near = 1 - smooth(...CROWNS_M, sample);
  const p = near > 0 ? grownAt(m) : null;
  if (!p?.open) return null;
  return Float32Array.from(
    { length: points.length / 2 },
    (_, i) => near * (1 - Math.min(1, Math.max(0, p.open!(points[2 * i]!, points[2 * i + 1]!)))),
  );
}

export function fullAt(m: Maker, points: ArrayLike<number>, sample: number, heightOnly = false): Float32Array {
  if (isSmall(m)) {
    const out = new Float32Array(points.length / 2 * GROUND);
    for (let i = 0; i < points.length / 2; i++) out.set([SMALL_FLOOR.z, ...SMALL_FLOOR.sent, 0.95], i * GROUND);
    return out;
  }
  if (isFungi(m)) {
    const g = fungiGround(m, points);
    const out = new Float32Array(points.length / 2 * GROUND);
    for (let i = 0; i < points.length / 2; i++) {
      out.set([g[4 * i]!, g[4 * i + 1]!, g[4 * i + 2]!, g[4 * i + 3]!, 0.95], i * GROUND);
    }
    return out;
  }
  if (isAlien(m)) {
    const g = alienGround(m);
    const out = new Float32Array(points.length / 2 * GROUND);
    const e = Math.max(0.05, sample);
    for (let i = 0; i < points.length / 2; i++) {
      const x = points[2 * i]!;
      const y = points[2 * i + 1]!;
      const z = g.bed(x, y, sample);
      const gx = (g.bed(x + e, y, sample) - g.bed(x - e, y, sample)) / (2 * e);
      const gy = (g.bed(x, y + e, sample) - g.bed(x, y - e, sample)) / (2 * e);
      out.set([z, ...g.colour(x, y, z, gx, gy, sample), 0.95], i * GROUND);
    }
    return out;
  }
  if (isRiver(m)) {
    const b = bedAt(m, points, sample);
    const out = new Float32Array(points.length / 2 * GROUND);
    for (let i = 0; i < points.length / 2; i++) {
      const q = i * BED;
      out.set([b[q]!, b[q + 1]!, b[q + 2]!, b[q + 3]!, 0.95, 0, b[q + 4]!, b[q + 5]!], i * GROUND);
    }
    return out;
  }
  if (!isLiving(m)) return groundAt(m, points, sample);
  const p = livingPlace(m);
  const out = new Float32Array(points.length / 2 * GROUND);
  for (let i = 0; i < points.length / 2; i++) {
    if (heightOnly && p.surface) {
      out[i * GROUND] = p.surface(points[2 * i]!, points[2 * i + 1]!, sample).z;
      continue;
    }
    const g = p.ground(points[2 * i]!, points[2 * i + 1]!, sample);
    out.set([g.z, ...g.sent, 0.95], i * GROUND);
  }
  return out;
}

export const designedMakers = { makerHere, reachOf, deepAt, broadAt, hiddenAt, fullAt, alienGlobe, globeLevel };
holdMakers(designedMakers);

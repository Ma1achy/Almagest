/** The sand under a place of a system's world, for whoever goes down there: the interface and the picture tools alike. */
import type { BodyScene } from '../../../engine/worlds/scene';
import { soilAt } from '../../planet/land/ground/soil';
import { bedOf } from './bed';
import { sandIn, type SmallThing } from '../thing';

/** `up`: direction on the ground's axes; `heightM`: of the land there. Null where there is no sand, or it is not known yet. */
export function sandUnder(ball: BodyScene['spheres'][number], up: readonly [number, number, number], heightM: number): SmallThing | null {
  const { land, radiusM, id } = ball; if (!land || land.planet && heightM < 0) return null;
  const soil = soilAt(land, radiusM, [...up]);
  // Shells: the nearer a sea with life in it, the more.
  return soil && sandIn(id, land, radiusM, up, seed => bedOf(soil, seed, land.planet ? Math.exp(-heightM / 4) : 0));
}
/** The scene with that sand in it. One at a time: the last one goes. */
export const withSand = (small: readonly SmallThing[] | undefined, sand: SmallThing): SmallThing[] => [...(small ?? []).filter(t => !t.name), sand];

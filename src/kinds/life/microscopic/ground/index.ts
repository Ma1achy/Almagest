import type { BodyScene } from '../../../../engine/simulate/worlds/scene';
import type { Soil } from '../../../../core/physics/matter/substances/land-light';
import { bedOf } from './bed';
import type { SmallThing } from '../../../../makers/shared/small/thing';
import { sandIn } from '../sand';

export function sandUnder(ball: BodyScene['spheres'][number], up: readonly [number, number, number], heightM: number, soil: Soil | null): SmallThing | null {
  const { land, radiusM, id } = ball; if (!land || land.planet && heightM < 0) return null;
  return soil && sandIn(id, land, radiusM, up, seed => bedOf(soil, seed, land.planet ? Math.exp(-heightM / 4) : 0));
}
export const withSand = (small: readonly SmallThing[] | undefined, sand: SmallThing): SmallThing[] => [...(small ?? []).filter(t => !t.name), sand];

import { laidOn, lonely, nodOn } from '../../engine/simulate/nods/stand';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import type { LaidRecord } from '../../makers/shared/records/things';
import type { Body, StarSystem } from '../../universe/systems/record';
import type { SceneOrbits } from './placement';

export function worksPart(system: StarSystem, body: Body, _distanceM: number, sphere: Sphere | undefined, flip: SceneOrbits['flip']): readonly LaidRecord[] {
  const own = sphere?.land ? nodOn(system, body, sphere.planet ?? null) : null;
  return [...own ? [laidOn(system, body, own)] : [], ...lonely(system, body.id, flip)];
}

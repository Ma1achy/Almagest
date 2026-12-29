import { laidOn, lonely, nodOn } from '../../engine/simulate/nods/stand';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import { roundsLaid } from '../../makers/built/craft/round';
import type { LaidRecord } from '../../makers/shared/records/things';
import type { Body, StarSystem } from '../../universe/systems/record';
import type { SceneOrbits } from './placement';

const LAND_RADII = 700;

export function worksPart(system: StarSystem, body: Body, distanceM: number, sphere: Sphere | undefined, flip: SceneOrbits['flip']): readonly LaidRecord[] {
  const craft = distanceM < LAND_RADII * body.radius ? roundsLaid(system, body, flip) : [];
  const own = sphere?.land ? nodOn(system, body, sphere.planet ?? null) : null;
  return [...craft, ...own ? [laidOn(system, body, own)] : [], ...lonely(system, body.id, flip)];
}

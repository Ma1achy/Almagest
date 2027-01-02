import { spinWay } from '../../core/physics/orbits/period';
import { bond, colour } from '../../engine/simulate/worlds/light/reflect';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import { ringPart } from '../../engine/simulate/worlds/system/ring';
import { shapeMiddleM, smallBodyOf } from '../../makers/cosmos/small-bodies/population';
import { STUFF } from '../../makers/cosmos/small-bodies/substance';
import type { Moment } from '../../universe/time/clock';
import { isSmallBody, gravity, type Body, type StarSystem, type Vector3 } from '../../universe/systems/record';
import type { SurfaceRecipe } from '../../makers/land/planet-sites/living/gives';
import { surfaceOf, surfaceWith } from '../deep-field/dated-surface';
import type { Axes } from './placement';

export function worldPart(s: StarSystem, b: Body, positionM: Vector3, [x, y, z]: Axes, moment: Moment, asked?: { readonly recipe?: SurfaceRecipe }): Sphere {
  const small = isSmallBody(b) ? smallBodyOf(s, b) : null;
  const table = small ? small.reflects : colour(b);
  const lies = positionM;
  if (small) {
    const rows = [x, y, z];
    shapeMiddleM(s, b).forEach((m, k) => { for (let q = 0; q < 3; q++) lies[q]! += m * rows[k]![q]!; });
  }
  const { land, air, planet } = asked ? surfaceWith(s, b, asked.recipe) : surfaceOf(s, b, moment);
  return { id: b.id, moon: b.kind === 'moon', position: lies, radiusM: b.radius, temperatureK: 0, albedo: b.bondAlbedo ?? Number(bond(table).toFixed(3)), reflects: table, gravity: gravity(b),
    spin: { pole: z, periodS: Math.abs(b.day), axes: [...x, ...y, ...z], way: spinWay(b.day) },
    ...(small ? { inertia: STUFF[small.stuff].inertia } : b.make === 'giant' || b.make === 'neptune' || b.make === 'cloud' ? { inertia: 20000 } : b.make === 'sea' ? { inertia: 8000 } : {}),
    ...ringPart(b),
    ...(land ? { land } : {}), ...(air ? { air } : {}), ...!(b.air > 0) && b.make !== 'giant' && b.make !== 'neptune' && { airless: true as const }, ...(planet ? { planet } : {}) };
}

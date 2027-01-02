import type { Frame } from '../../core/physics/frames/coordinates';
import { largest } from '../../engine/run/level/visible';
import type { BodyScene, Sphere } from '../../engine/simulate/worlds/scene';
import { ringReachM } from '../../engine/simulate/worlds/system/ring';
import { turnOf } from '../../universe/systems/orbits/orbit';
import { luminosity, type StarSystem, type Vector3 } from '../../universe/systems/record';
import type { Moment } from '../../universe/time/clock';
import { cometsPart } from './comets';
import { fieldPart, sub3 } from './field';
import type { BodyLand } from './lands';
import type { BodyOval } from './ovals';
import { sceneOrbits } from './placement';
import { sunParts } from './sun';
import { worksPart } from './works';
import { worldPart } from './world';

export { systemFrame } from './placement';
export { airOf, landOf, lives } from './surface';
export { surfaceOf } from '../deep-field/dated-surface';

export const MOST = 16, MOST_EVER = 32;

type Detail = { focalPx: number; before: readonly Sphere[]; all?: true; dated?: true; oval?: BodyOval; lands?: BodyLand; wanted?: string };

export function placed(s: StarSystem, frame: Frame, time: Moment, eye: Vector3 | null, most = MOST, kept?: string, view?: Detail): BodyScene {
  const orbit = sceneOrbits(s, time), { where, positionM, basisInScene, flip } = orbit;
  const suns = s.bodies.filter(b => b.kind === 'star');
  const all = s.bodies.filter(b => b.kind !== 'star').map(b => {
    const p = where.get(b.id)!, d = orbit.distanceM(b.id, eye), lit = suns.reduce((a, x) => { const q = where.get(x.id)!; return a + luminosity(x) / Math.max(1, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2); }, 0);
    return { b, d, size: b.radius / d, light: lit * (b.radius / d) ** 2 };
  }).sort((x, y) => Number(y.size > .01) - Number(x.size > .01) || y.light - x.light || (x.b.id < y.b.id ? -1 : 1));
  const near = [...all].sort((x, y) => y.size - x.size);
  const limit = view?.all ? all.length : Math.max(1, Math.min(most, MOST_EVER) - suns.length);
  const first = near.filter((x, i) => !i || x.b.id === kept).slice(0, limit);
  const others = all.filter(x => !first.includes(x));
  if (eye && all.length > limit) {
    const candidates = others.map(({ b, d }) => ({
      key: b.id, radiusPx: (view?.focalPx ?? 1) * Math.max(b.radius, ringReachM(b)) / d,
    }));
    const picked = largest(candidates, limit - first.length, new Set(view?.before.map(s => s.id)));
    const ids = new Set(picked.map(x => x.key));
    first.push(...others.filter(x => ids.has(x.b.id)));
  } else first.push(...others.slice(0, limit - first.length));
  const closest = near.find(x => first.includes(x));
  const spheres = sunParts(s, suns, orbit);
  let closestSphere: Sphere | undefined;
  for (const { b, d } of first) {
    const axes = basisInScene(turnOf(s, b, time));
    const world = worldPart(s, b, positionM(b.id), axes, time, view?.lands && { recipe: b.id === view.wanted || d < view.focalPx * b.radius ? view.lands(b.id) : undefined });
    if (view?.oval && d < view.focalPx * b.radius && b.air > 0) {
      world.aurora = view.oval(b.id, axes, flip);
    } else if (!view?.dated && (view?.all || closest?.b === b) && d < 30 * b.radius) {
      Object.assign(world, fieldPart(s, b, suns, sub3(positionM, b, suns), axes));
    }
    if (closest?.b === b) closestSphere = world;
    spheres.push(world);
  }
  const comets = cometsPart(s, orbit), laid = closest ? worksPart(s, closest.b, closest.d, closestSphere, flip) : [];
  return { frame, time, spheres, omittedBalls: all.length - first.length, omittedGrounds: 0, omittedAir: 0, detailed: 2, calm: .04, ...laid.length && { laid }, ...comets.length && { comets } };
}

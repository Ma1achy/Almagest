import { spinWay } from '../../../core/physics/orbits/period';
import type { Moment } from '../../../universe/time/clock';
import { sub } from '../../../core/math/vec';
import { places, turnOf } from '../../../universe/systems/orbits/orbit';
import { luminosity, starsUnder, type Body, type StarSystem } from '../../../universe/systems/record';
import { cometActivity, type CometActivity, type CometState, type DustOrbit } from './comet';
import { movingBody } from './moving';
import { smallBodyOf } from './population';

export function cometNow(s: StarSystem, comet: Body, time: Moment): CometActivity | undefined {
  const state = cometStateOf(s, comet, time);
  return state && cometActivity(state);
}

const sunsOver = (s: StarSystem, comet: Body) => comet.about ? starsUnder(s, comet.about) : [];
export const starOver = (s: StarSystem, comet: Body): Body | undefined => sunsOver(s, comet).reduce<Body | undefined>((a, b) => a && luminosity(a) >= luminosity(b) ? a : b, undefined);

export function dustOrbitOf(s: StarSystem, comet: Body, time: Moment): DustOrbit | undefined {
  const suns = sunsOver(s, comet), sun = starOver(s, comet);
  if (!sun) return undefined;
  const { posM, velMs } = movingBody(s, comet.id, time), at = places(s, time).get(sun.id)!;
  return { starWatts: suns.reduce((sum, b) => sum + luminosity(b), 0), starKg: sun.mass, fromStarM: sub(posM, at), velocityMs: velMs };
}

export function cometStateOf(s: StarSystem, comet: Body, time: Moment): CometState | undefined {
  const orbit = dustOrbitOf(s, comet, time);
  if (!orbit) return undefined;
  const { small, form } = smallBodyOf(s, comet);
  const bodyAxes = turnOf(s, comet, time);
  return {
    address: comet.id, seed: small.seed, form, radiusM: small.radiusM, dayS: small.dayS, way: spinWay(comet.day),
    ...orbit,
    bodyAxes,
  };
}

import type { Moment } from '../../../universe/time/clock';
import { scale, sub } from '../../../core/math/vec';
import { places, turnOf } from '../../../universe/systems/orbits/orbit';
import { luminosity, starsUnder, type Body, type StarSystem } from '../../../universe/systems/record';
import { cometActivity, type CometActivity, type CometState, type DustOrbit } from './comet';
import { movingBody } from './moving';
import { smallBodyOf } from './population';

export function cometNow(s: StarSystem, comet: Body, time: Moment): CometActivity | undefined {
  const state = cometStateOf(s, comet, time);
  return state && cometActivity(state);
}

export function dustOrbitOf(s: StarSystem, comet: Body, time: Moment): DustOrbit | undefined {
  const suns = comet.about ? starsUnder(s, comet.about) : [];
  if (!suns.length) return undefined;
  const sun = suns.reduce((a, b) => luminosity(b) > luminosity(a) ? b : a);
  const { posM, velMs } = movingBody(s, comet.id, time), at = places(s, time).get(sun.id)!;
  return { starWatts: suns.reduce((sum, b) => sum + luminosity(b), 0), starKg: sun.mass, fromStarM: sub(posM, at), velocityMs: velMs };
}

export function cometStateOf(s: StarSystem, comet: Body, time: Moment): CometState | undefined {
  const orbit = dustOrbitOf(s, comet, time);
  if (!orbit) return undefined;
  const { small, form } = smallBodyOf(s, comet);
  const [x, y, z] = turnOf(s, comet, time);
  return {
    address: comet.id, seed: small.seed, form, radiusM: small.radiusM, dayS: small.dayS, way: comet.day < 0 ? 1 : -1,
    ...orbit,
    // source: rows of session/star-systems/scene.ts `placed`: the ground's middle axis is turned about
    bodyAxes: [x, scale(y, -1), z],
  };
}

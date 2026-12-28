import type { Moment } from '../../../universe/time/clock';
import { places, turnOf } from '../../../universe/systems/orbits/orbit';
import { luminosity, starsUnder, type Body, type StarSystem, type Vector3 } from '../../../universe/systems/record';
import { cometActivity, type CometActivity } from './comet';
import { movingBody } from './moving';
import { smallBodyOf } from './population';

export function cometNow(s: StarSystem, comet: Body, time: Moment): CometActivity | undefined {
  const suns = comet.about ? starsUnder(s, comet.about) : [];
  if (!suns.length) return undefined;
  const sun = suns.reduce((a, b) => luminosity(b) > luminosity(a) ? b : a), { small, form } = smallBodyOf(s, comet);
  const { posM, velMs } = movingBody(s, comet.id, time), at = places(s, time).get(sun.id)!, fromStarM = posM.map((v, i) => v - at[i]!) as Vector3;
  const [x, y, z] = turnOf(s, comet, time), toSun = (axis: Vector3) => -(axis[0] * fromStarM[0] + axis[1] * fromStarM[1] + axis[2] * fromStarM[2]);
  return cometActivity({
    address: comet.id, seed: small.seed, form, radiusM: small.radiusM, dayS: small.dayS, way: comet.day < 0 ? 1 : -1,
    starWatts: suns.reduce((sum, b) => sum + luminosity(b), 0), starKg: sun.mass, fromStarM, velocityMs: velMs,
    // source: rows of session/star-systems/scene.ts `placed`: the ground's middle axis is turned about
    sunOnBody: [toSun(x), -toSun(y), toSun(z)],
  });
}

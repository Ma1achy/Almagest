import { across, add, len, scale, sub, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../core/result';
import { wayBase } from '../../../makers/built/ways/record';
import { directionFromLatLon } from '../../../makers/built/ways/ground-sample';
import type { Answer, Take } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { StarSystem } from '../../../universe/systems/record';
import { SECOND, steps, type Moment } from '../../../universe/time/clock';
import { rootOf, systemOf } from '../../worlds/bodies';
import { turningWith } from '../../worlds/turning';
import { outward } from '../../../universe/systems/orbits/outward';
import type { Leg, TripPass } from '../leg';
import type { Spot } from '../order';

export async function walkLeg(take: Take, record: StarSystem, address: PlaceKey, body: string, from: Spot, to: Spot, departMoment: Moment): Promise<Answer<Leg>> {
  const faces = await take('ways');
  if (!faces.ok) return faces;
  const here = await faces.value.of({ address, moment: departMoment });
  if (!here.ok) return here;
  const found = await here.value.between({ from: directionFromLatLon(from.latRad, from.lonRad), to: directionFromLatLon(to.latRad, to.lonRad), mover: 'walker' });
  if (!found.ok) return found;
  const way = found.value, walker = wayBase('walker');
  if (way.knots.length < 2) return failed({ kind: 'outside-law', law: 'walking route', says: 'The way has no length to walk' });
  const eyeM = walker.parts.body.heightM;
  const times = way.knots.map(knot => Number(knot.arriveMoment - departMoment) / Number(SECOND));
  const durationS = times.at(-1)!;
  if (!(durationS > 0)) return failed({ kind: 'outside-law', law: 'walking route', says: 'The way takes no time to walk' });
  const sys = systemOf(record, departMoment), flip = outward(record), root = rootOf(sys);
  const bodyFixed = (i: number): Vec3 => {
    const knot = way.knots[i]!;
    return scale(knot.dir, way.radiusM + (knot.figureRiseM ?? 0) + knot.surfaceHeightM + knot.offsetFromSurfaceM + eyeM);
  };
  const passes: TripPass[] = [];
  let last = '';
  for (const [i, knot] of way.knots.entries()) {
    const what = knot.why === last ? '' : knot.why;
    if (what) passes.push({ atS: times[i]!, what, distanceM: knot.cumulativeDistanceM });
    last = knot.why;
  }
  return succeeded({
    kind: 'walk', says: `Walk ${(way.totalDistanceM / 1000).toFixed(2)} km to the ship`, startS: 0, durationS, aboardS: durationS, burns: [], passes,
    at(tS) {
      const t = Math.min(durationS, Math.max(0, tS));
      let i = 1;
      while (i < times.length - 1 && times[i]! < t) i++;
      const a = bodyFixed(i - 1), b = bodyFixed(i), span = times[i]! - times[i - 1]!, share = span > 0 ? (t - times[i - 1]!) / span : 1;
      const local = add(a, sub(b, a), share), elapsed = steps(t), turning = turningWith(record, sys, body, elapsed);
      const centre = flip(sys.from(root, body, elapsed).r), stride = sub(b, a);
      const positionM = add(centre, turning.out(local));
      const up = unit(sub(positionM, centre));
      return { star: 0, positionM, ahead: len(stride) ? unit(turning.out(stride)) : across(up), up };
    },
  });
}

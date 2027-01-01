import { cos, sin } from '../../core/math/det';
import { failed, succeeded } from '../../core/result';
import { period } from '../../core/physics/orbits/conic';
import type { Answer, Take } from '../../universe/address/faces';
import type { PlaceKey } from '../../universe/address/place-key';
import type { StarSystem } from '../../universe/systems/record';
import { land } from '../ship/fly';
import { momentAt, type Journey } from '../ship/record';
import { made, type Way } from '../ship/ride';

export async function landFromOrbit(way: Way, system: StarSystem, address: PlaceKey, take: Take, eyeHeightM: number): Promise<Answer<Journey>> {
  const { journey, sys } = way;
  const tail = journey.pieces.at(-1), goal = sys.get(journey.to.world);
  if (tail?.kind !== 'coast' || tail.frame !== goal.id || goal.kind === 'giant' || goal.kind === 'star') {
    return failed({ kind: 'outside-law', law: 'landing', says: 'Choose a destination with solid ground and an arrival orbit' });
  }
  const beginS = tail.t1 + period(tail.path) / 4;
  const descent = land(sys, goal.id, tail.path, beginS, Math.min(15000, goal.radius * .01), 0);
  const arrival = momentAt(journey, descent.t), start = momentAt(journey, 0);
  if (!arrival.ok || !start.ok) return failed({ kind: 'outside-law', law: 'journey clock', says: 'Use a valid departure date' });
  const surface = await take('ground');
  if (!surface.ok) return surface;
  const ground = await surface.value.of({ address, moment: arrival.value });
  if (!ground.ok) return ground;
  const { lat, lon, pieces } = descent, horizontal = cos(lat);
  const spot = ground.value.at({ direction: [horizontal * cos(lon), horizontal * sin(lon), sin(lat)], cellM: eyeHeightM });
  if (!spot.ok) return spot;
  const landing = pieces.at(-1)!;
  if (landing.kind !== 'ground') return failed({ kind: 'outside-law', law: 'landing', says: 'The descent must end on solid ground' });
  const height = spot.value.figureRiseM + spot.value.reliefM + eyeHeightM;
  landing.up[3] = goal.radius + height;
  const lead = { ...tail, t1: pieces[0]!.t0 };
  const to = { world: goal.id, how: 'ground' as const, lat, lon, height };
  return succeeded(made(sys, system, start.value, [...journey.pieces.slice(0, -1), lead, ...pieces], journey.kind, way.watch,
    journey.from, to, journey.dv + descent.dv, true));
}

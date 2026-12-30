import { failed, succeeded, type Result } from '../../../../../core/result';
import * as det from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { insideAtDepth } from '../../../../../makers/cosmos/interiors/face';
import { HOLDERS } from '../../../../../makers/cosmos/interiors/places/holds';
import { livingPlanet } from '../../../../../makers/land/planet-sites/living/of-body';
import { giantStormsAt } from '../../../../../makers/land/weather/giant/index';
import type { AnswerFault, Take } from '../../../../../universe/address/faces';
import type { Moment } from '../../../../../universe/time/clock';
import { weatherWorldFromPlanet } from '../../living/air/weather-climate';
import { giantMedium, giantPlaceAt } from '../deep/medium';
import { kindOf, mapOwn } from '../look';
import { KINDS, type KindName } from '../kinds';
import { giantRecordOf } from '../profile';
import { descent, PROBE } from './descent';
import { decksAt, fallSampleAt, type Falling } from './flow';

export interface Asked { readonly args: readonly string[]; readonly address: string | null; readonly moment: Moment; readonly take: Take }
export type AskedFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

const usage = (say: string): Result<never, AskedFault> => failed({ kind: 'usage', say });
const LEAST_BAR = 0.01, MOST_BAR = 1e7;
// source: the size of the parcel the fall is asked about.
const FOOTPRINT_M = 100;

export async function fallingAt(take: Take, address: string, moment: Moment): Promise<Result<Falling & { readonly kind: KindName }, AskedFault>> {
  const planets = await take('planet');
  if (!planets.ok) return planets;
  const found = await planets.value.of({ address, moment });
  if (!found.ok) return found;
  const { system, body } = found.value;
  if (body.make !== 'giant' && body.make !== 'neptune') return failed({ kind: 'nothing-there', address, what: 'a giant to fall into' });
  const interiors = await take('interior');
  if (!interiors.ok) return interiors;
  const inside = await interiors.value.of({ address, moment });
  if (!inside.ok) return inside;
  const planet = livingPlanet(system, body, inside.value);
  if (!planet.sky) return failed({ kind: 'part-not-in-yet', what: 'orbital sunlight for this atmosphere' });
  return succeeded({ record: giantRecordOf(planet), world: weatherWorldFromPlanet(planet, body.radius, planet.sky), profile: inside.value, ring: body.ring, kind: kindOf(planet) });
}

export function directionOf(latitudeDeg: number, longitudeDeg: number): Vector3 {
  const lat = latitudeDeg * Math.PI / 180, lon = longitudeDeg * Math.PI / 180, across = det.cos(lat);
  return [across * det.cos(lon), across * det.sin(lon), det.sin(lat)];
}

export async function fallAsked(asked: Asked): Promise<Result<object, AskedFault>> {
  const address = asked.args[0] && asked.args[0] !== 'here' ? asked.args[0] : asked.address;
  if (!address) return usage('Give the address of a giant, or visit one first');
  const [latitude = 0, longitude = 0, bar] = asked.args.slice(1).map(Number);
  if (![latitude, longitude].every(Number.isFinite) || Math.abs(latitude) > 90) return usage('Give latitude and longitude in degrees');
  if (bar !== undefined && !(bar >= LEAST_BAR && bar <= MOST_BAR)) return usage(`Give a pressure from ${LEAST_BAR} to ${MOST_BAR} bar`);
  const falling = await fallingAt(asked.take, address, asked.moment);
  if (!falling.ok) return falling;
  const direction = directionOf(latitude, longitude);
  const decks = decksAt(falling.value, direction, asked.moment);
  if (bar !== undefined) {
    const map = await mapOwn(falling.value.kind, falling.value.world.radiusM);
    if (!map.ok) return failed({ kind: 'part-not-in-yet', what: 'the weather map of this giant: ' + map.error.message });
    const at = fallSampleAt(falling.value, direction, bar, asked.moment);
    const place = giantPlaceAt({ falling: falling.value, map: map.value, kind: KINDS[falling.value.kind] }, direction, FOOTPRINT_M, asked.moment);
    const cloud = giantMedium(place)(at.altitudeM - FOOTPRINT_M, at.altitudeM + FOOTPRINT_M);
    return succeeded({ address, latitude, longitude, decks, at, there: place.sample(at.altitudeM, FOOTPRINT_M), cloud });
  }
  const fall = descent(falling.value, direction, asked.moment);
  const end = fall[fall.length - 1]!;
  const inside = insideAtDepth(falling.value.profile, Math.max(0, -end.altitudeM));
  return succeeded({
    address, latitude, longitude, craft: PROBE, decks, fall,
    storms: giantStormsAt(falling.value.record, falling.value.world, asked.moment).length,
    ends: end.holds.length ? null : {
      bar: end.bar, depthM: -end.altitudeM, warmthK: end.warmthK, afterS: end.afterS, ...inside.ok && { in: inside.value.zoneName },
      why: HOLDERS.every(holder => end.warmthK >= holder.mostK) ? 'hotter than any solid stays solid' : 'hotter or pressed harder than any solid has been held',
    },
  });
}

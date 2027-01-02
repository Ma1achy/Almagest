import { add, scale, sub } from '../../core/math/vec';
import { parsecM } from '../../core/physics/constants';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../core/result';
import { directionFromLatLon } from '../../makers/built/ways/ground-sample';
import { wayBase } from '../../makers/built/ways/record';
import type { StarAround } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { Answer, Take } from '../../universe/address/faces';
import { holds, placeKey, placeParts, type PlaceKey } from '../../universe/address/place-key';
import type { StarSystem } from '../../universe/systems/record';
import { steps, type Moment } from '../../universe/time/clock';
import { arrivalOrbit } from '../route/choice';
import { systemOf } from '../worlds/bodies';
import { orbitAfter, planShipWay, shipWayAtMoment, type PlannedShipWay, type ShipEndpoint } from '../ways/lanes';
import { timed, type Leg, type TripBurn, type TripPass } from './leg';
import { cruiseLeg, passing, whenAt } from './legs/cruise';
import { captureLeg, escapeLeg, orbitLeg } from './legs/escape';
import { around } from './legs/system';
import { walkLeg } from './legs/walk';
import { wayLeg } from './legs/way';
import { saved, type Stop, type TripOrder } from './order';

export interface TripStar { readonly address: PlaceKey; readonly atPc: Vec3 }
export interface Trip {
  readonly order: TripOrder;
  readonly stars: readonly [from: TripStar, to: TripStar];
  readonly apartM: Vec3;
  readonly legs: readonly Leg[];
  readonly durationS: number;
  readonly aboardS: number;
  readonly burns: readonly TripBurn[];
  readonly passes: readonly TripPass[];
}

interface End { readonly address: PlaceKey; readonly body?: string; readonly record: StarSystem }

async function endOf(take: Take, stop: Stop, moment: Moment): Promise<Answer<End>> {
  const parts = placeParts(stop.address);
  if (!parts.ok || !parts.value.star) return failed({ kind: 'nothing-there', address: stop.address, what: 'a star or a world of one for a route' });
  const { galaxy, star, body } = parts.value, address = placeKey({ galaxy, star });
  const births = await take('births');
  if (!births.ok) return births;
  const born = await births.value.of({ address, moment });
  if (!born.ok) return born;
  const record = born.value.system;
  if (body && !record.bodies.some(b => b.id === body)) return failed({ kind: 'nothing-there', address: stop.address, what: 'a world of this system' });
  return succeeded({ address, ...body && { body }, record });
}

interface Found extends TripStar { readonly near: StarAround['near'] }
async function starAt(take: Take, address: PlaceKey, moment: Moment): Promise<Answer<Found>> {
  const face = await take('star-around');
  if (!face.ok) return face;
  const around = await face.value.of({ address, moment });
  return around.ok ? succeeded({ address, atPc: around.value.star.atPc, near: around.value.near }) : around;
}

async function groundHeight(take: Take, address: PlaceKey, latRad: number, lonRad: number, moment: Moment): Promise<Answer<number>> {
  const face = await take('ground');
  if (!face.ok) return face;
  const ground = await face.value.of({ address, moment });
  if (!ground.ok) return ground;
  const at = ground.value.at({ direction: directionFromLatLon(latRad, lonRad), cellM: 1 });
  return at.ok ? succeeded(at.value.reliefM) : at;
}

function flown(record: StarSystem, from: ShipEndpoint, to: ShipEndpoint, moment: Moment): Answer<PlannedShipWay> {
  const way = planShipWay(wayBase('ship'), from, to, moment, record);
  return way.ok ? succeeded(way.value) : failed({ kind: 'outside-law', law: 'spaceflight', says: way.error.why });
}

function assembled(order: TripOrder, stars: Trip['stars'], apartM: Vec3, legs: readonly Leg[]): Trip {
  let startS = 0;
  const placed = legs.map(leg => {
    const at = startS;
    startS += leg.durationS;
    return { ...leg, startS: at };
  });
  return {
    order, stars, apartM, legs: placed, durationS: startS, aboardS: placed.reduce((sum, leg) => sum + leg.aboardS, 0),
    burns: placed.flatMap(leg => timed(leg.burns, leg.startS)), passes: placed.flatMap(leg => timed(leg.passes, leg.startS)),
  };
}

const keptTours = new WeakMap<StarSystem, { readonly key: string; readonly trip: Trip }>();

export async function planTrip(take: Take, order: TripOrder): Promise<Answer<Trip>> {
  const { departMoment, pushMps2 } = order;
  if (!(pushMps2 > 0 && Number.isFinite(pushMps2))) return failed({ kind: 'outside-law', law: 'route', says: 'Choose a positive push in m/s²' });
  const from = await endOf(take, order.from, departMoment);
  if (!from.ok) return from;
  const to = await endOf(take, order.to, departMoment);
  if (!to.ok) return to;
  const a = from.value, b = to.value;
  if (order.from.address.split('>')[0] !== order.to.address.split('>')[0]) return failed({ kind: 'part-not-in-yet', what: 'a route between galaxies' });
  if (order.to.spot) return failed({ kind: 'part-not-in-yet', what: 'a landing at a chosen spot' });
  if (!a.body) return failed({ kind: 'nothing-there', address: order.from.address, what: 'a world to set out from' });
  if (order.pad && !order.from.spot) return failed({ kind: 'outside-law', law: 'route', says: 'A walk to a ship starts from a spot on the ground' });
  const origin = await starAt(take, a.address, departMoment);
  if (!origin.ok) return origin;

  const legs: Leg[] = [];
  let elapsedS = 0;
  const now = () => departMoment + steps(elapsedS);
  const flyOn = (leg: Leg) => { legs.push(leg); elapsedS += leg.durationS; };
  const fromKey = order.from.address;

  let start: ShipEndpoint = { worldId: a.body, kind: 'orbit' };
  if (order.from.spot) {
    const pad = order.pad ?? order.from.spot;
    if (order.pad) {
      const walk = await walkLeg(take, a.record, fromKey, a.body, order.from.spot, order.pad, departMoment);
      if (!walk.ok) return walk;
      flyOn(walk.value);
    }
    const heightM = await groundHeight(take, fromKey, pad.latRad, pad.lonRad, now());
    if (!heightM.ok) return heightM;
    start = { worldId: a.body, kind: 'ground', latRad: pad.latRad, lonRad: pad.lonRad, heightM: heightM.value };
  }

  const via = order.via ?? [], apart = via.find(stop => stop.spot || !holds(a.address, stop.address));
  if (apart || via.length && a.address !== b.address) return failed({ kind: 'part-not-in-yet', what: 'a stop on the way outside the orbits of one star system' });
  const key = saved(order), kept = keptTours.get(a.record);
  if (kept?.key === key) return succeeded(kept.trip);
  if (a.address === b.address) {
    for (const stop of [...via, order.to]) {
      const end = await endOf(take, stop, now());
      if (!end.ok) return end;
      const { body } = end.value;
      if (!body) return failed({ kind: 'nothing-there', address: stop.address, what: 'a world to go to' });
      const way = flown(a.record, start, { worldId: body, kind: 'orbit' }, now());
      if (!way.ok) return way;
      flyOn(wayLeg('transfer', `Fly to ${way.value.system.get(body).name}`, a.record, way.value, now(), body));
      const path = orbitAfter(way.value);
      start = { worldId: body, kind: 'orbit', ...path && { path } };
    }
    const trip = assembled(order, [origin.value, origin.value], [0, 0, 0], legs);
    if (!order.from.spot) keptTours.set(a.record, { key, trip });
    return succeeded(trip);
  }

  const target = b.body ?? (b.record.bodies.find(body => body.kind === 'planet') ?? b.record.bodies.find(body => body.kind === 'star'))?.id;
  if (!target) return failed({ kind: 'nothing-there', address: order.to.address, what: 'a world or star to go round' });
  const first = await starAt(take, b.address, departMoment);
  if (!first.ok) return first;
  const towards = sub(first.value.atPc, origin.value.atPc);

  let parked = undefined;
  if (start.kind === 'ground') {
    const way = flown(a.record, start, { worldId: a.body, kind: 'orbit' }, now());
    if (!way.ok) return way;
    const launchedAt = now();
    flyOn(wayLeg('launch', `Launch from ${systemOf(a.record, departMoment).get(a.body).name}`, a.record, way.value, launchedAt));
    const end = shipWayAtMoment(way.value, way.value.arriveMoment);
    parked = { r: end.positionInFrameM, v: end.velocityInFrameMps };
  }
  const here = around(a.record, now(), a.body, arrivalOrbit(systemOf(a.record, now()), a.body), parked);
  const leave = escapeLeg(here, towards, pushMps2);
  if (!leave.ok) return leave;
  flyOn(leave.value.leg);

  // source: the flight to a star takes the same time to a part in a billion whichever orbit it ends in, so each pass gains nine places
  let arriveS = elapsedS, destination: TripStar = first.value, capture, cruise, apartM: Vec3 = [0, 0, 0];
  for (let pass = 0; pass < 4; pass++) {
    const at = departMoment + steps(arriveS);
    // source: OURS, the second pass asks where the star stands at the arrival; later ones move that by a part in a billion of the flight, in which a star goes some kilometres
    if (pass === 1) {
      const later = await starAt(take, b.address, at);
      if (!later.ok) return later;
      destination = later.value;
    }
    apartM = scale(sub(destination.atPc, origin.value.atPc), parsecM);
    capture = captureLeg(around(b.record, at, target, arrivalOrbit(systemOf(b.record, at), target)), pushMps2);
    if (!capture.ok) return capture;
    cruise = cruiseLeg(leave.value.restM, add(apartM, capture.value.restM), apartM, pushMps2);
    if (!cruise.ok) return cruise;
    arriveS = elapsedS + cruise.value.durationS;
  }
  if (!cruise?.ok || !capture?.ok) return failed({ kind: 'outside-law', law: 'route', says: 'No crossing was found' });
  const lengthM = Math.hypot(...sub(add(apartM, capture.value.restM), leave.value.restM));
  const passes = await passing(origin.value, origin.value.atPc, destination.atPc, whenAt(cruise.value, leave.value.restM, lengthM, apartM), [a.address, b.address]);
  if (!passes.ok) return passes;
  flyOn({ ...cruise.value, passes: passes.value });
  const at = now();
  flyOn(capture.value.leg);
  const there = around(b.record, at, target, arrivalOrbit(systemOf(b.record, at), target));
  flyOn(orbitLeg(there, capture.value.shiftS, capture.value.leg.durationS));
  return succeeded(assembled(order, [origin.value, destination], apartM, legs));
}


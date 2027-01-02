import { beforeAll, expect, it } from 'vitest';
import { dot, len, sub } from '../../../../src/core/math/vec';
import { seams } from '../../../../src/journey/ship/record';
import { poseAt, watchedS } from '../../../../src/journey/trip/flight';
import flights from '../../../../src/journey/trip/flights.json';
import { WATCHED_S } from '../../../../src/journey/trip/leg';
import { restored, saved, type TripOrder } from '../../../../src/journey/trip/order';
import { planTrip, type Trip } from '../../../../src/journey/trip/plan';
import route from '../../../../src/journey/trip/plug';
import { arrivalOrbit } from '../../../../src/journey/route/choice';
import { rootOf, systemOf } from '../../../../src/journey/worlds/bodies';
import { orbitAfter, planShipWay, type PlannedShipWay } from '../../../../src/journey/ways/lanes';
import { wayBase } from '../../../../src/makers/built/ways/record';
import { plugs } from '../../../../src/session/plug/cards';
import { commonIn } from '../../../../src/universe/common';
import { facesFor } from '../../../../src/session/plug/faces';
import { laidSystem } from '../../../../src/universe/systems/laid';
import { outward } from '../../../../src/universe/systems/orbits/outward';
import { makeSystem } from '../../../../src/universe/systems/make';
import { bodyOf } from '../../../../src/universe/systems/record';
import { places, turnOf } from '../../../../src/universe/systems/orbits/orbit';
import { steps, type Moment } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

const sol = laidSystem('sol'), DAY = 86400, flip = outward(sol);
const how = commonIn({ systems: { 'laid-records.realSky': 1 } });

let order: TripOrder, trip: Trip, first: PlannedShipWay, second: PlannedShipWay;
beforeAll(async () => {
  order = valueOf(restored(JSON.stringify(flights['earth-moon-mars'])));
  trip = valueOf(await planTrip(facesFor(plugs, { seed: 1, how })(route), order));
  first = valueOf(planShipWay(wayBase('ship'), { worldId: 'Earth', kind: 'orbit' }, { worldId: 'Moon', kind: 'orbit' }, order.departMoment, sol));
  second = valueOf(planShipWay(wayBase('ship'), { worldId: 'Moon', kind: 'orbit', path: orbitAfter(first)! }, { worldId: 'Mars', kind: 'orbit' }, first.arriveMoment, sol));
}, 300_000);

const drawn = (id: string, at: Moment) => flip(places(sol, at).get(id)!);

it.each([0, 400, 1100, 3000])('flies among the worlds where they are drawn, %i days on', day => {
  const sys = systemOf(sol, 0n), at = places(sol, steps(day * DAY)), root = rootOf(sys);
  for (const id of ['Earth', 'Moon', 'Mars', 'Jupiter', 'Io', 'Pluto', 'Charon']) {
    const there = sub(at.get(id)!, at.get('Sun')!), own = sub(sys.from(root, id, day * DAY).r, sys.from(root, 'Sun', day * DAY).r);
    expect(len(sub(own, there)), id).toBeLessThan(10);
  }
});

it('goes from the Earth round the Moon to Mars, and each part begins in the orbit the last one ended in', () => {
  expect(trip.legs.map(leg => leg.says)).toEqual(['Fly to Moon', 'Fly to Mars']);
  const [a, b] = trip.legs as [Trip['legs'][number], Trip['legs'][number]];
  expect(len(sub(b.at(0).positionM, a.at(a.durationS).positionM))).toBeLessThan(1);
  for (const way of [first, second]) {
    const { place, speed } = seams(way as never, way.system);
    expect(place).toBeLessThan(10);
    expect(speed).toBeLessThan(.1);
  }
});

it('stands in an orbit of the drawn Moon and then of the drawn Mars', () => {
  let at = order.departMoment;
  for (const [i, id] of ['Moon', 'Mars'].entries()) {
    const leg = trip.legs[i]!;
    at += steps(leg.durationS);
    expect(len(sub(leg.at(leg.durationS).positionM, drawn(id, at))) / arrivalOrbit(systemOf(sol, at), id)).toBeCloseTo(1, 4);
  }
});

it('sees the world it nears at the end of each part, with no cut at the joint', () => {
  for (const [i, id] of ['Moon', 'Mars'].entries()) {
    const { positionM, ahead } = trip.legs[i]!.at(trip.legs[i]!.durationS), at = order.departMoment + steps(trip.legs[i]!.startS + trip.legs[i]!.durationS);
    // source: the page is at least forty degrees wide
    expect(dot(ahead, sub(drawn(id, at), positionM)) / len(sub(drawn(id, at), positionM)), id).toBeGreaterThan(Math.cos(.8));
  }
  const jointS = WATCHED_S.transfer, a = poseAt(trip, jointS - 1e-7), b = poseAt(trip, jointS + 1e-7);
  expect(len(sub(a.positionM, b.positionM))).toBeLessThan(5);
  expect(dot(a.look, b.look)).toBeGreaterThan(.999);
  expect(watchedS(trip)).toBe(2 * WATCHED_S.transfer);
});

it('leaves on another day, and the ground under it turns as the drawn one', async () => {
  const other = valueOf(await planTrip(facesFor(plugs, { seed: 1, how })(route), { ...order, departMoment: steps(200 * DAY) }));
  expect(other.legs.map(leg => leg.says)).toEqual(['Fly to Moon', 'Fly to Mars']);
  const at = steps(200 * DAY) + steps(other.durationS);
  expect(len(sub(other.legs[1]!.at(other.legs[1]!.durationS).positionM, drawn('Mars', at))) / arrivalOrbit(systemOf(sol, at), 'Mars')).toBeCloseTo(1, 4);
  for (const id of ['Earth', 'Moon', 'Mars', 'Triton']) expect(len(sub(systemOf(sol, at).ground(id, 0).x, turnOf(sol, bodyOf(sol, id)!, at)[0])), id).toBeLessThan(1e-6);
});

it('flies about the heavier world of a generated pair whose middle lies inside it, and about the middle of any other', () => {
  const twins = Array.from({ length: 400 }, (_, i) => makeSystem({ seed: 1 + i, mass: 1, age: 4, metals: 0 })).flatMap(system => system.bodies.filter(b => b.twin && b.about && b.orbit).map(twin => ({ system, twin, primary: bodyOf(system, twin.about!)! })));
  const inside = twins.filter(({ twin, primary }) => twin.orbit!.a * twin.mass / (twin.mass + primary.mass) < primary.radius), apart = twins.filter(one => !inside.includes(one));
  expect(apart.length).toBeGreaterThan(0);
  for (const { system, twin, primary } of twins) {
    const at = steps(90 * DAY), sys = systemOf(system, 0n), root = rootOf(sys), places_ = places(system, at), round = inside.some(one => one.twin === twin);
    expect(sys.get(twin.id).parent).toBe(round ? primary.id : primary.id + '+' + twin.id);
    for (const id of [primary.id, twin.id]) expect(len(sub(sys.from(root, id, 90 * DAY).r, places_.get(id)!)) / primary.orbit!.a, `${system.spec.seed} ${id}`).toBeLessThan(1e-9);
  }
});

it('is saved with its stops and read again', () => {
  expect(valueOf(restored(saved(order)))).toEqual(order);
});

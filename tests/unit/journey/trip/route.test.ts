import { beforeAll, expect, it } from 'vitest';
import { add, dot, len, scale, sub } from '../../../../src/core/math/vec';
import { parsecM } from '../../../../src/core/physics/constants';
import { childFrame, convert, universeFrame, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../src/core/result';
import { defaultCamera, type CameraState } from '../../../../src/engine/render/camera/flight/state';
import { APPROACH_S, flight, poseAt, watchedS } from '../../../../src/journey/trip/flight';
import { WATCHED_S } from '../../../../src/journey/trip/leg';
import { restored, saved, stopOf, type TripOrder } from '../../../../src/journey/trip/order';
import { planTrip, type Trip } from '../../../../src/journey/trip/plan';
import route from '../../../../src/journey/trip/plug';
import { tripAt } from '../../../../src/journey/trip/sample';
import { plugs } from '../../../../src/session/plug/cards';
import type { Plug } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import { systemAnchor } from '../../../../src/session/star-systems/placement';
import { NONE } from '../../../../src/universe/common';
import { SECOND, steps } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

const town = '10/273/448/247/0>14/-1/0/0/16403>A5@10,20', other = '10/273/448/247/0>14/0/-1/-1/1535';
const pad = { latRad: 10.001 * Math.PI / 180, lonRad: 20 * Math.PI / 180 };

// source: test fixture, ground at one height and a straight way of 111 m walked in 80 s
const land: Plug = {
  id: 'test-land', name: 'Flat ground and a straight way', ticket: 'test',
  gives: {
    ground: { open: async () => ({ of: async () => succeeded({ radiusM: 1, at: ({ direction }: { direction: readonly number[] }) => succeeded({ reliefM: 100, figureRiseM: 0, normal: [...direction] as Vec3, rockId: 'test', looseM: 0 }) }) }) },
    ways: { open: async () => ({ of: async asked => succeeded({ between: async ({ from, to }) => succeeded({
      whoId: 'walker', worldAddress: asked.address, radiusM: radiusM, departMoment: asked.moment, arriveMoment: asked.moment + 80n * SECOND, totalCostS: 80, totalDurationS: 80, totalDistanceM: 111,
      coarseKnots: [], stats: {} as never,
      knots: [from, to].map((dir, i) => ({ dir, positionM: dir, surfaceHeightM: 100, offsetFromSurfaceM: 0, layer: 'ground' as const, mode: 'walk' as const, level: 20, arriveMoment: asked.moment + BigInt(i * 80) * SECOND, cumulativeCostS: i * 80, cumulativeDistanceM: i * 111, why: i ? 'flat ground' : 'departure' })),
    }) }) }) },
  },
};

let radiusM = 1, trip: Trip, order: TripOrder;
const take = () => facesFor([land, ...plugs.filter(plug => !plug.gives?.ground && !plug.gives?.ways)], { seed: 1, how: NONE })(route);

beforeAll(async () => {
  const births = valueOf(await take()('births'));
  const born = valueOf(await births.of({ address: town.split('>').slice(0, 2).join('>'), moment: 0n }));
  radiusM = born.system.bodies.find(body => body.id === 'A5')!.radius;
  order = { from: valueOf(stopOf(town)), to: valueOf(stopOf(other)), pad, pushMps2: 12, departMoment: 0n };
  trip = valueOf(await planTrip(take(), order));
}, 300_000);

const inFirst = (star: 0 | 1, at: Vec3): Vec3 => star ? add(at, trip.apartM) : at;

it('goes on foot, up, out of the orbit, across and into an orbit of the other star', () => {
  expect(trip.legs.map(leg => leg.kind)).toEqual(['walk', 'launch', 'escape', 'cruise', 'capture', 'orbit']);
  expect(trip.burns.map(burn => burn.what)).toContain('Turn over and brake');
  expect(trip.passes.length).toBeGreaterThan(3);
  expect(trip.passes.map(pass => pass.atS)).toEqual(trip.passes.map(pass => pass.atS).slice().sort((a, b) => a - b));
  expect(trip.aboardS).toBeLessThan(trip.durationS);
});

it('joins its legs with no step in place', () => {
  for (let i = 1; i < trip.legs.length; i++) {
    const before = trip.legs[i - 1]!, leg = trip.legs[i]!, a = before.at(before.durationS), b = leg.at(0);
    const gap = len(sub(inFirst(b.star, b.positionM), inFirst(a.star, a.positionM)));
    // source: the walker's eye and the middle of the standing ship are a few metres apart
    expect(gap).toBeLessThan(i === 1 ? 30 : 1);
  }
});

it('answers any date of the journey', () => {
  const half = valueOf(tripAt(trip, steps(trip.durationS / 2)));
  expect(half.kind).toBe('cruise');
  expect(half.aboardS).toBeLessThan(half.outsideS);
  expect(len(half.velocityMps)).toBeGreaterThan(1e8);
  expect(valueOf(tripAt(trip, -SECOND)).outsideS).toBe(0);
  expect(valueOf(tripAt(trip, steps(2 * trip.durationS))).kind).toBe('orbit');
});

it('is saved as its order and planned again to the same flight', async () => {
  const again = valueOf(await planTrip(take(), valueOf(restored(saved(order)))));
  expect(again.durationS).toBeCloseTo(trip.durationS, 3);
  expect(restored('{')).toMatchObject({ ok: false });
});

it('is watched with no cut at any joint', () => {
  let beganS = 0;
  for (let i = 0; i < trip.legs.length - 1; i++) {
    beganS += WATCHED_S[trip.legs[i]!.kind];
    const a = poseAt(trip, beganS - 1e-4), b = poseAt(trip, beganS + 1e-4);
    expect(len(sub(inFirst(b.star, b.positionM), inFirst(a.star, a.positionM)))).toBeLessThan(5);
    expect(dot(a.look, b.look)).toBeGreaterThan(.999);
    expect(dot(a.up, b.up)).toBeGreaterThan(.999);
  }
});

it('moves the camera from where the visitor stands to the other star', async () => {
  const scene = childFrame(universeFrame(), { id: 'test galaxy', kind: 'galaxy', unitPc: 1000, radius: 1e5 });
  const frameOf = (i: 0 | 1) => systemAnchor(scene, trip.stars[i].atPc.map(x => x / scene.unitPc) as Vec3, trip.stars[i].address);
  let camera: CameraState = defaultCamera(), date = -1n;
  const start = frameOf(0), first = poseAt(trip, 0);
  camera = { ...camera, mode: 'fly', flyPos: [...convert({ frame: start, cell: [0, 0, 0], offset: scale(first.positionM, 1.001) }, scene).offset] as Vec3, flyQuat: [0, 0, 0, 1] };
  camera.place = { at: { frame: start, cell: [0, 0, 0], offset: scale(first.positionM, 1.001) }, flyPos: [...camera.flyPos!] };
  const visit = {
    camera: () => camera, look: (next: CameraState) => { camera = next; }, setMoment: (next: bigint) => { date = next; },
    go: async () => { throw Error('A route never jumps to a place'); }, change: async () => succeeded(undefined),
    flightFramesAt: async (asked: { address: string }) => succeeded({ reference: frameOf(asked.address === trip.stars[0].address ? 0 : 1), scene }),
  };
  const show = flight(visit, trip);
  valueOf(await show(-APPROACH_S));
  const offStart = () => len(sub(convert(camera.place!.at, start).offset, first.positionM));
  expect(offStart()).toBeCloseTo(.001 * len(first.positionM), -2);
  valueOf(await show(-1e-6));
  expect(offStart()).toBeLessThan(10);
  valueOf(await show(watchedS(trip)));
  expect(camera.place!.at.frame.id).toBe(trip.stars[1].address);
  expect(len(sub(camera.place!.at.offset, trip.legs.at(-1)!.at(trip.legs.at(-1)!.durationS).positionM))).toBeLessThan(1);
  expect(date).toBeGreaterThan(steps(trip.durationS) - SECOND);
  expect(parsecM * len(sub(trip.stars[1].atPc, trip.stars[0].atPc))).toBeCloseTo(len(trip.apartM), -3);
});

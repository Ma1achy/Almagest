import { expect, it } from 'vitest';
import { len, sub } from '../../../../src/core/math/vec';
import { convert, universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../src/core/result';
import { defaultCamera, type CameraState } from '../../../../src/engine/render/camera/flight/state';
import { rideJourney } from '../../../../src/journey/ship/playback';
import { seams } from '../../../../src/journey/ship/record';
import journeys from '../../../../src/journey/ship/plug';
import { systemOf } from '../../../../src/journey/worlds/bodies';
import ages from '../../../../src/session/ages/plug';
import map from '../../../../src/session/map/plug';
import type { Plug } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import { sceneOrbits, systemFrame } from '../../../../src/session/star-systems/placement';
import births from '../../../../src/universe/births/plug';
import { placeKey, placeParts } from '../../../../src/universe/address/place-key';
import { NONE } from '../../../../src/universe/common';
import { steps } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

// source: star-tree near 10/273/448/247/0 0 0 0 30 5 at seed 1.
const address = '10/273/448/247/0>14/-1/0/0/16403';
const moment = 0n;
const world = { seed: 1, how: NONE };
const eyeHeightM = 2;
const groundHeightM = 1723;

it('plans an addressed course from the map and samples the same flight at touchdown', async () => {
  const measurements: { address: string; moment: bigint }[] = [];
  const terrain: Plug = {
    id: 'test-ground', name: 'Ground for the flight test', ticket: 'test',
    gives: { ground: { open: async () => ({ of: async asked => {
      measurements.push(asked);
      return succeeded({ radiusM: 1, at: ({ direction }) => succeeded({ reliefM: groundHeightM, figureRiseM: 0, normal: direction, rockId: 'test', looseM: 0 }) });
    } }) } },
  };
  const observer = { id: 'test', name: 'Observer', ticket: 'test', reads: ['map', 'journeys', 'births'] } satisfies Plug;
  const take = facesFor([births, ages, map, journeys, terrain], world)(observer);
  const birth = valueOf(await take('births')), chart = valueOf(await take('map')), flight = valueOf(await take('journeys'));
  const { system } = valueOf(await birth.of({ address, moment }));
  const visit = valueOf(await chart.of({ address, moment }));
  const view = { widthPx: 1920, heightPx: 1080, most: 128 };
  const picture = valueOf(await visit.settle(view));
  const parts = valueOf(placeParts(address));
  const planets = system.bodies.filter(body => body.kind === 'planet');
  const targetIndex = planets.findIndex((body, index) => index > 0 && body.make !== 'giant' && body.make !== 'neptune');
  const origin = planets[targetIndex - 1]!, target = planets[targetIndex]!;
  const from = placeKey({ ...parts, body: origin.id }), to = placeKey({ ...parts, body: target.id });
  const mark = picture.marks.find(mark => mark.address === to)!;
  expect(picture.marks.filter(mark => mark.address === to)).toHaveLength(1);
  expect(picture.coming).toEqual([]);
  expect(valueOf(visit.pick(view, mark.xPx, mark.yPx))).toEqual(mark);
  expect(valueOf(visit.pick({ ...view, most: 0 }, mark.xPx, mark.yPx))).toBeNull();
  expect(picture.missing).toContainEqual(expect.objectContaining({ kind: 'not-in-yet', face: 'works' }));

  const { journey, path } = valueOf(await visit.course(from, { to: mark.address, mode: 'coast', land: true, eyeHeightM }, 16));
  expect(journey.to).toMatchObject({ address: to, how: 'ground', height: groundHeightM + eyeHeightM });
  expect(path.address).toBe(address);
  expect(path.pointsM).toHaveLength(16);
  const end = moment + steps(journey.pieces.at(-1)!.t1);
  expect(measurements).toEqual([{ address: to, moment: end }]);
  const rail = systemOf(system, moment);
  const joints = seams(journey, rail);
  expect(joints.place).toBeLessThan(0.1);
  expect(joints.speed).toBeLessThan(0.05);

  const reader = valueOf(await flight.of({ address: from, moment }));
  const arrived = valueOf(reader.at(journey, end));
  expect(reader.at({ ...journey, reference: '10/273/448/247/0>14/-1/0/0/16404' }, end)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(arrived.piece).toBe('ground');
  expect(arrived.aboardS).toBeGreaterThan(0);
  expect(arrived.aboardS).toBeLessThan(arrived.outsideS);
  expect(arrived.positionM).toEqual(path.pointsM.at(-1));
  const placed = sceneOrbits(system, end).positionM(target.id);
  expect(len(sub(arrived.positionM, placed)) - target.radius).toBeCloseTo(groundHeightM + eyeHeightM, 0);
  const restored = JSON.parse(JSON.stringify(journey)) as typeof journey;
  expect(valueOf(reader.at(restored, end))).toEqual(arrived);

  const scene = universeFrame(), reference = systemFrame(system, scene, [.02, .01, 0], address);
  let camera = defaultCamera(), date = moment;
  const actor = {
    camera: () => camera,
    look: (next: CameraState) => { camera = next; },
    setMoment: (next: bigint) => { date = next; },
    go: async () => succeeded(undefined),
    change: async () => succeeded(undefined),
    flightFramesAt: async () => succeeded({ reference, scene }),
  };
  const halfway = end / 2n;
  valueOf(await rideJourney(reader, restored, halfway, actor));
  const middleCamera = camera;
  valueOf(await rideJourney(reader, restored, end, actor));
  expect(camera).not.toEqual(middleCamera);
  expect(date).toBe(end);
  expect(convert(camera.place!.at, scene).offset).toEqual(camera.flyPos);
  expect(len(sub(camera.place!.at.offset, arrived.positionM))).toBeLessThan(.001);
});

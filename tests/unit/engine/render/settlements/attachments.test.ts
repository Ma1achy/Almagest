import { expect, it, vi } from 'vitest';
import { childFrame, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../src/core/result';
import type { WorldAsk } from '../../../../../src/engine/render/level/open-world';
import type { WorldLevel } from '../../../../../src/engine/render/level/world';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { buildWorldInfrastructure } from '../../../../../src/makers/built/networks';
import networkPlug from '../../../../../src/makers/built/networks/plug';
import { buildWorldCivilisation, momentAtElapsedYears } from '../../../../../src/makers/built/settlements';
import settlementsPlug from '../../../../../src/makers/built/settlements/plug';
import type { Plug } from '../../../../../src/session/plug/contract';
import { openPlugs } from '../../../../../src/session/plug/worlds';
import type { PlaceAsked } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { SECOND } from '../../../../../src/universe/time/clock';
import { makeTestEye, sampleLevels } from '../level/sample';
import { sampleCauses } from '../../simulate/settlements/causes';
import { LAND } from '../../simulate/settlements/land';

it('draws addressed levels for both resolved bodies under the shared selection budget', async () => {
  const root = universeFrame();
  const planets = ['A1', 'A2'].map((body, i) => {
    const pictureKey = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body });
    const causes = sampleCauses(100 + i, { bodyAddress: pictureKey });
    return {
      address: pictureKey, pictureKey, causes, sphere: { land: {} }, ring: false,
      own: childFrame(root, { id: body, kind: 'body', radius: causes.radiusM * 4, unitPc: 1 / 3.085677581e16 }),
    };
  });
  const time = momentAtElapsedYears(0n, 2400);
  const earth = buildWorldCivilisation(planets[0]!.causes, { peoplesRarity: 1 }, time,
    { forcePresent: true, originMoment: 0n }, { ...LAND, regionCount: 1, gridSize: 32 })!;
  const built = buildWorldInfrastructure(earth, 1);
  if (!built.ok) throw new Error(built.error.kind);
  const peopleAsked = vi.fn(async (_asked: PlaceAsked) => succeeded({
    people: earth.record, sites: () => succeeded([]), world: async () => succeeded(earth),
  }));
  const networkAsked = vi.fn(async (_asked: PlaceAsked) => succeeded({
    nets: () => succeeded([]), flow: () => succeeded(Object.values(built.value.worldSolvedByKind)[0]!),
    infrastructure: () => succeeded(built.value),
  }));
  const fixtures = { id: 'fixtures', name: 'Fixtures', ticket: 'fixtures', gives: {
    peoples: { open: async () => ({ of: peopleAsked }) },
    networks: { open: async () => ({ of: networkAsked }) },
  } } satisfies Plug;
  const worlds = openPlugs([fixtures, settlementsPlug, networkPlug], { seed: 101, how: { ...NONE, peoples: 1 } }, () => {});
  const systems: WorldLevel<(typeof planets)[number]> = {
    here: () => planets, size: () => ({ distanceM: earth.causes.radiusM * 100, radiusM: earth.causes.radiusM, errorM: 0 }),
    children: () => [], flat: () => {},
  };
  const picture = (budget: number, moment = time) => {
    const eye = makeTestEye(planets[0]!.own, [0, 0, earth.causes.radiusM * 120], moment);
    const ask: WorldAsk = { request: { ...eye, viewChanged: true, debug: { ...DEBUG } }, camera: eye.camera, bodies: null };
    worlds.begin(ask.request);
    const levels = { systems, ...worlds.levels(ask).levels };
    worlds.hang(levels);
    return sampleLevels({ roots: ['systems'], levels }, eye, budget).reading;
  };
  picture(8);
  await vi.waitFor(() => expect(worlds.late).toEqual([]));
  picture(8);
  await vi.waitFor(() => expect(worlds.late).toEqual([]));
  expect(peopleAsked.mock.calls.map(([place]) => place)).toEqual(planets.map(({ address }) => ({ address, moment: time })));
  expect(networkAsked).toHaveBeenCalledTimes(2);
  const read = picture(8);
  expect(read.faults).toEqual([]);
  expect(read.chosen.systems).toBe(2);
  expect(read.chosen['settlements/world']).toBe(2);
  expect(read.chosen['infrastructure/world']).toBe(2);
  expect(picture(2).chosen).toEqual({ systems: 2 });
  expect(picture(8, time + 1n).chosen).toEqual({ systems: 2, 'settlements/world': 2, 'infrastructure/world': 2 });
  expect(peopleAsked).toHaveBeenCalledTimes(2);
  const after = time + 86400n * SECOND + 1n;
  const pending = picture(8, after);
  expect(pending.chosen).toEqual({ systems: 2, 'settlements/world': 2, 'infrastructure/world': 2 });
  expect(new Set(worlds.late)).toEqual(new Set(planets.map(({ address }) => address)));
  await vi.waitFor(() => expect(worlds.late).toEqual([]));
  expect(peopleAsked.mock.calls.slice(2).map(([place]) => place.moment)).toEqual([after, after]);
});

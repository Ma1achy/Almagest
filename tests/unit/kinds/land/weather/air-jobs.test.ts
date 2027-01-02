import { expect, it } from 'vitest';
import { childFrame, PC_PER_KM, positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../src/core/result';
import { makeDefaultDebugConfig } from '../../../../../src/engine/render/camera/defaults';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { WorldAsk } from '../../../../../src/engine/render/level/open-world';
import type { GroundBody } from '../../../../../src/engine/render/level/system';
import type { Eye } from '../../../../../src/engine/render/level/world';
import { airHead } from '../../../../../src/engine/render/volume/air/record';
import { vacuumView } from '../../../../../src/engine/render/volume/air/vacuum';
import { airSpot } from '../../../../../src/kinds/land/planet/living/air/jobs';
import plug from '../../../../../src/kinds/land/planet/living/air/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Faces } from '../../../../../src/universe/address/faces';
import { placeParts } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { steps, written } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const radiusM = 6371000;
const address = '10/263/248/270/0>0/0/0/0/24222>C5';
const universe = { seed: 11, how: NONE };
const time = steps(43200);

it('anchors weather to a reproducible ground cell and coarsens with projected size', () => {
  const spot = airSpot([radiusM, 0, 0], radiusM, 800);
  expect(airSpot([radiusM, 1, 0], radiusM, 800)).toEqual(spot);
  expect(airSpot([radiusM, spot.cellM, 0], radiusM, 800)).not.toEqual(spot);
  expect(airSpot([radiusM * 2, 0, 0], radiusM, 800).cellM).toBeGreaterThan(spot.cellM);
  expect(airSpot([radiusM * 2, 0, 0], radiusM, 1600).cellM).toBeLessThan(airSpot([radiusM * 2, 0, 0], radiusM, 800).cellM);
});

it('asks the dated air face from the worker and publishes the same block through world selection', async () => {
  const data = new Float32Array(airHead.rows * 4);
  data[airHead.float('globe', 'topKm')] = 75;
  const asked: string[] = [];
  const air: Faces['air'] = { async of(place) {
    asked.push(place.address + '/' + written(place.moment));
    const view = () => succeeded({ ...vacuumView([], [0, 0, 0, 0], radiusM, 0), pack: () => succeeded(data) });
    return succeeded({ at: () => succeeded({
      pressurePa: 100000, temperatureK: 270, radiusM, scaleM: 8000, topM: 75000,
      hazeOpticalDepth: 0, dustOpticalDepth: 0, why: [],
      open: view, *opening() { yield; return view(); },
    }) });
  } };
  const take = facesFor([{ ...plug, gives: { air: { open: async () => air } } }], universe)(plug);
  const [source] = await plug.jobs.open(undefined, () => take);
  const spot = airSpot([radiusM, 0, 0], radiusM, 800);
  const job = { ...universe, address, ticks: written(time), revision: 0, spot };
  const made = valueOf(await source!.jobs.solve.run(job));
  expect(made?.outerKm).toBe(75);
  expect(await source!.jobs.solve.run({ ...job, ticks: 'bad' })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  const system = universeFrame();
  const own = childFrame(system, { id: address, kind: 'body', unitPc: PC_PER_KM / 1000 });
  const body: GroundBody = { address, system, own, distanceM: radiusM, ring: false, place: valueOf(placeParts(address)),
    sphere: { id: 'C5', position: [0, 0, 0], radiusM, albedo: 0, temperatureK: 270 } };
  const camera = defaultCamera(1088, 612), frames = { scene: system, known: [system, own] };
  const eye: Eye = { address, camera, frames, sceneOffset: [0, 0, 0], at: positionAt(own, [radiusM, 0, 0]), time, focalPx: 800 };
  const ask: WorldAsk = { camera, bodies: null, request: { address, camera, frames, time, viewChanged: true,
    debug: { ...makeDefaultDebugConfig(), system: 'interstellar/light' }, picture: true, pictureBands: visibleBands } };
  let wake: () => void;
  const ready = new Promise<void>(resolve => { wake = resolve; });
  const world = await plug.world.open({ ...universe, take, cause: () => 0, wake: () => wake() });
  expect(world.levels({ ...ask, request: { ...ask.request, pictureBands: undefined } })).toEqual({});
  world.begin!(ask.request);
  const layer = world.levels(ask)['planet-air/volume']!;
  const item = [...layer.here(body, eye)][0]!;
  expect(world.late).toContain(address);
  await ready;
  const out = new FlatScene();
  layer.flat(item, eye, out, 1, 1);
  expect(world.faults).toEqual([]);
  expect(out.volumes.get('air/' + address)?.data).toEqual(made?.data);
  expect(out.spaces[0]).toMatchObject({ airColumns: [{ address, outerKm: 75, up: spot.direction }] });
  expect(asked).toEqual(Array(2).fill(address + '/' + written(time)));
});

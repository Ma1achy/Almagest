import { expect, it, vi } from 'vitest';
import { Passing } from '../../../../src/engine/run/level/passing';
import { childFrame, positionAt, universeFrame, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { reasonOf } from '../../../../src/engine/run/jobs/priority';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { drawnMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { FlatBodies } from '../../../../src/session/bodies';
import { SIDE } from '../../../../src/session/things/ground';

const radiusM = 6.4e6, FOCAL_PX = 500, address = '10/273/448/247/0>8/12/3/0/17';

it('makes the climate of the goal and of the next world ahead, of no third, and lets go of one that is turned away from before it began', async () => {
  const frame = childFrame(universeFrame(), { kind: 'system', id: address, radius: 1e13, unitPc: 1 });
  const places: Record<string, Vec3> = { 1: [0, 0, 0], 2: [0, 3e9, 0], 3: [0, 6e9, 0], 4: [0, 9e9, 0] };
  const spheres = Object.entries(places).map(([id, position]) => {
    const planet = { ...WORLDS.wet, seed: 7300 + Number(id) };
    return { id, position, temperatureK: 290, radiusM, land: { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet } };
  });
  const systems = [{ scene: { frame, spheres, time: 0n, detailed: 4 }, frames: { scene: frame, known: [] } }];
  const jobs = new Jobs({ size: 4, stop() {}, run: () => new Promise(() => {}) });
  const asked: { world: number; job: string; reason: string; px: number; signal?: AbortSignal }[] = [];
  vi.spyOn(jobs, 'request').mockImplementation((_, job, data, reason, signal, px) => {
    const world = (data as { planet: { seed: number } }).planet.seed - 7300;
    asked.push({ world, job, reason: reasonOf(reason), px: px!(), signal });
    return job === 'charter' ? Promise.resolve({}) as never : new Promise<never>((_, fail) => { signal?.addEventListener('abort', () => { fail(new DOMException('', 'AbortError')); }); });
  });
  const bodies = new FlatBodies(() => {}, () => drawnMaker(SIDE, jobs), () => jobs);
  let nowS = 0;
  const look = async (at: Vec3, goal?: string) => {
    bodies.begin([], new Passing(nowS += .1));
    bodies.end(systems, positionAt(frame, at), undefined, goal && `${address}>${goal}`, FOCAL_PX);
    await vi.dynamicImportSettled();
  };
  const climates = () => asked.filter(({ job, signal }) => job === 'climate' && !signal?.aborted);
  await look([5e10, 0, 0]);
  expect(climates(), 'worlds that nobody nears get no climate').toEqual([]);
  await look([5e10, 0, 0], '4');
  expect(climates()).toMatchObject([{ world: 4, reason: 'going', px: FOCAL_PX }]);
  for (const x of [5e9, 4.5e9, 4e9]) await look([x, 1.4e9, 0], '4');
  expect(climates().map(({ world }) => world).sort(), 'the goal and the nearest to come').toEqual([1, 4].sort());
  for (const x of [4.5e9, 5e9]) await look([x, 1.4e9, 0], '3');
  expect(climates().map(({ world }) => world), 'another goal, and no longer towards the first').toEqual([3]);
  expect(bodies.faults, 'a world let go is no fault').toEqual([]);
  jobs.stop();
});

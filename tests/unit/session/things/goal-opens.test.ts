import { expect, it, vi } from 'vitest';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { atOnce } from '../../../../src/makers/cosmos/galaxy/slices';
import { charterSteps } from '../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../src/makers/land/planet-sites/living/record';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { drawnMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import type { FeetAsk } from '../../../../src/kinds/land/planet/requests';
import { groundJobs } from '../../../../src/kinds/land/planet/land/page/work';
import type { GroundView } from '../../../../src/kinds/land/planet/land/ground/ask';
import { FlatBodies } from '../../../../src/session/bodies';
import { SIDE } from '../../../../src/session/things/ground';

it('makes the first ground of a goal while the eye is elsewhere, tells its height, and draws that ground in the first picture there', async () => {
  const planet = { ...WORLDS.wet, seed: 102951 }, radiusM = 6e6, own = universeFrame();
  const land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: 3, planet }, charter = atOnce(charterSteps(planet, radiusM));
  const jobs = new Jobs({ size: 2, stop() {}, ahead: () => true, async run<T>(_: string, job: string, data: unknown) {
    if (job === 'charter') return charter as T;
    if (job === 'feet') return groundJobs.feet.run(data as FeetAsk) as T;
    return new Promise<T>(() => {});
  } });
  const bodies = new FlatBodies(() => {}, () => drawnMaker(SIDE, jobs), () => jobs), level = bodies.level();
  const view: GroundView = { eye: [6000.002, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], focalPx: 400, widthPx: 600, heightPx: 400 };
  bodies.preload({ frame: own.id, land, radiusM, asked: { address: '10/35/-9/-16/0>9/0/1/1/69>A1', moment: 0n }, view });
  let nowS = 1;
  await vi.waitFor(() => {
    bodies.begin([], nowS += 1 / 60);
    bodies.end();
    expect(bodies.opened?.heightM).toBeDefined();
  }, 20_000);
  const { eyeKm, heightM } = bodies.opened!;
  expect(eyeKm).toEqual(view.eye);
  bodies.begin([], nowS += 1 / 60);
  const standing = { ...view, eye: [view.eye[0] + heightM! / 1000, 0, 0] as GroundView['eye'] };
  const body = { sphere: { radiusM, land }, own, view: standing, distanceM: radiusM, place: { galaxy: '10/35/-9/-16/0', star: [9, 0, 1, 1, 69] as const, body: 'A1' } };
  const drawn = [...level.here(body as Parameters<typeof level.here>[0], {} as Parameters<typeof level.here>[1]) ?? []];
  bodies.end();
  expect(drawn.length, 'no picture without ground').toBeGreaterThan(0);
  expect(Math.abs(bodies.feet[0]!.heightM - heightM!)).toBeLessThan(.01);
}, 60_000);

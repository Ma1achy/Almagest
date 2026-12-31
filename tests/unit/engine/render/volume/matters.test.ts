import { expect, it } from 'vitest';
import { len, type Vector3 } from '../../../../../src/core/math/vec';
import { parsecM } from '../../../../../src/core/physics/constants';
import { succeeded } from '../../../../../src/core/result';
import { makeDefaultDebugConfig } from '../../../../../src/engine/render/camera/defaults';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { FlatStars } from '../../../../../src/engine/render/debug-picture/points/stars';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import { galaxyMatter, marchedParts } from '../../../../../src/engine/render/volume/galaxies/matter';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import lightPicturePlug from '../../../../../src/engine/render/picture/plug';
import { gasDiscsOf } from '../../../../../src/engine/render/volume/light/galaxy-midplanes';
import { interstellar } from '../../../../../src/engine/render/volume/scene/interstellar';
import { INTERSTELLAR_JOB_ID, interstellarJobs, type GalaxyMatterAsk } from '../../../../../src/engine/render/volume/scene/jobs';
import type { LuminousSpace } from '../../../../../src/engine/render/volume/scene/radiance';
import { FlatTree } from '../../../../../src/engine/render/volume/tree/content';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { Memory } from '../../../../../src/engine/run/memory/usage';
import { Jobs, type Crew } from '../../../../../src/engine/run/jobs/queue';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { plugFaults } from '../../../../../src/session/plug/register';
import { NONE } from '../../../../../src/universe/common';
import { SECOND } from '../../../../../src/universe/time/clock';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';

it('makes the matter of a galaxy coarse first in a worker, keeps it until the finer stands, and sends each block to the page once', async () => {
  expect(plugFaults(plugs)).toEqual([]);
  expect(lightPicturePlug.id).toBe(INTERSTELLAR_JOB_ID);
  expect(await lightPicturePlug.jobs()).toEqual([interstellarJobs]);

  const address = '10/273/448/247/0', moment = 0n;
  const universe = { seed: 1, how: NONE }, faces = facesFor(plugs, universe);
  const gasPlug = plugs.find(p => p.id === 'nebulae')!;
  const laws = valueOf(await atPlace(faces(gasPlug), 'galaxy', { address, moment }));
  const data = { structureCtx: laws.structure };
  const frame = sceneFrame(data.structureCtx.units.kpcPerUnit);
  const tree = new FlatTree(frame, data, gasDiscsOf(data));
  const frames = { scene: frame, known: [frame] };

  const pendingJobs: { source: string; job: string; data: unknown; resolve: (v: object) => void }[] = [];
  const started: string[] = [], out = new FlatScene();
  const crew: Crew = {
    size: 4,
    hands: 2,
    run(source, job, req) {
      started.push(job);
      return new Promise<object>(resolve => {
        pendingJobs.push({ source, job, data: req, resolve });
      });
    },
    stop() {},
  };
  const jobs = new Jobs(crew, () => {}, undefined, new Memory(64 << 20, 60_000, () => 0));

  const movedListeners = new Set<(keys: readonly string[]) => void>();
  let syncGasCalls = 0;
  const mockTake: Parameters<typeof interstellar>[0]['take'] = async name => {
    if (name === 'nebulae') {
      return succeeded({
        moved(fn: (keys: readonly string[]) => void) { movedListeners.add(fn); return () => movedListeners.delete(fn); },
        async of() {
          return succeeded({
            children: [],
            near: () => [],
            gas() { syncGasCalls++; return succeeded({ gasMsunPc3: 1, atomicCm3: 1, molecularCm3: 0, ionisedCm3: 0, temperatureK: 100, dustPerGas: 0.01, flowKmS: [0, 0, 0], verySmallDustMsunPc3: 0.001, smallDustMsunPc3: 0.002, largeDustMsunPc3: 0.007, darkMsunPc3: 1, starsPerPc3: 1, lightLsunPc3: 1, magneticMicroG: 1, cosmicEvCm3: 1 }); },
          });
        },
      } as never);
    }
    if (name === 'light') {
      return succeeded({
        moved(fn: (keys: readonly string[]) => void) { movedListeners.add(fn); return () => movedListeners.delete(fn); },
        async of() {
          return succeeded({
            gives: () => succeeded({ totalWatts: 1e36 }),
          });
        },
      } as never);
    }
    return { ok: false, error: { kind: 'not-in-yet', face: name, asker: 'test' } };
  };

  let wakes = 0;
  const world = interstellar({ ...universe, take: mockTake, wake: () => { wakes++; }, cause: () => 0 }, jobs);

  const flushJobs = async (predicate: (j: { job: string; data: unknown }) => boolean) => {
    const ready: typeof pendingJobs = [];
    for (let i = pendingJobs.length - 1; i >= 0; i--) {
      if (predicate(pendingJobs[i]!)) {
        ready.push(pendingJobs[i]!);
        pendingJobs.splice(i, 1);
      }
    }
    for (const item of ready) {
      if (item.job === 'regions' || item.job === 'nebulae') {
        item.resolve({ result: succeeded([]) });
      } else if (item.job === 'stir') {
        item.resolve({ words: new Uint32Array(4) });
      } else {
        const { side } = item.data as GalaxyMatterAsk;
        item.resolve({ result: succeeded(marchedParts(laws.structure).map(ctx => galaxyMatter(ctx, 64)).map(matter => ({ ...matter, side }))) });
      }
    }
    await new Promise(r => setTimeout(r, 0));
    await new Promise(r => setTimeout(r, 0));
  };

  let now = moment;
  const stepFrame = (flyPos: Vector3, errorPx = 1, includeGalaxy = true) => {
    const camera = { ...defaultCamera(64, 64), mode: 'fly' as const, flyPos, flyQuat: [0, 0, 0, 1] as [number, number, number, number], fovYDeg: 60 };
    const request: BareRequest = {
      address, time: now, camera, frames, pictureBands: visibleBands, viewChanged: true,
      debug: { ...makeDefaultDebugConfig(), system: 'interstellar/light' },
    };
    world.begin!(request);
    const levels = world.levels({ request, camera, bodies: null });
    const radiusM = 6 * frame.unitPc * parsecM;
    const home = {
      address, camera, radiusM, distanceM: len(flyPos) * frame.unitPc * parsecM,
      galaxy: { address, frame, radiusM, stars: { tree, near: { kept: undefined } } as unknown as FlatStars },
    };
    const reading = makeFrame({
      roots: ['homes'],
      levels: {
        ...levels,
        homes: {
          here: () => includeGalaxy ? [home] : [],
          size: () => ({ radiusM, distanceM: home.distanceM, errorM: 0 }),
          attached: () => world.roots,
          children: () => [],
          flat() {},
        },
      },
    }, request, { errorPx, budget: 256 }, out, true);
    const space = (out.spaces as LuminousSpace[]).find(s => s.light);
    return { reading, light: space?.light, news: out.volumes.take([]) };
  };

  const asked = () => pendingJobs.filter(j => j.job === 'matter').map(j => (j.data as GalaxyMatterAsk).side);
  stepFrame([0, 0, 6]);
  expect(syncGasCalls).toBe(0);
  await new Promise(r => setTimeout(r, 0));
  await flushJobs(j => j.job === 'regions');

  stepFrame([0, 0, 6]);
  await new Promise(r => setTimeout(r, 0));

  const waiting = stepFrame([0, 0, 6]);
  expect(waiting.light!.parts).toHaveLength(0);
  expect(world.late).toContain(address);
  expect(asked()).toEqual([64]);

  await flushJobs(j => j.job === 'matter');
  const coarse = stepFrame([0, 0, 6]);
  await flushJobs(j => j.job === 'nebulae' || j.job === 'stir');
  expect(coarse.light!.parts).toHaveLength(1);
  expect(asked()[0]).toBeGreaterThan(64);
  expect(stepFrame([0, 0, 6]).light!.parts[0]!.matter).toBe(coarse.light!.parts[0]!.matter);

  await flushJobs(j => j.job === 'matter');
  const fine = stepFrame([0, 0, 6]), part = fine.light!.parts[0]!;
  expect(part.matter).not.toBe(coarse.light!.parts[0]!.matter);
  expect(fine.news.blocks.map(block => block.key)).toEqual([part.matter, part.tree]);
  expect(stepFrame([0, 0, 6]).news.blocks).toEqual([]);
  expect(stepFrame([0, 0, 1]).news.blocks.map(block => block.key)).toEqual([part.tree]);

  const before = started.length;
  stepFrame([0, 0, 6], Infinity, false);
  for (let i = 0; i < 5; i++) expect(stepFrame([0, 0, 6]).light!.parts).toHaveLength(1);
  expect(started.length).toBe(before);
  expect(syncGasCalls).toBe(0);

  for (let frame = 0; frame < 30; frame++) {
    now += SECOND / 60n;
    expect(stepFrame([0, 0, 6]).light!.parts).toHaveLength(1);
    await new Promise(r => setTimeout(r, 0));
  }
  expect(started.slice(before)).toEqual([]);

  for (const fn of movedListeners) fn([address + '>1/0/0/0/1']);
  expect(wakes).toBeGreaterThan(0);
  jobs.stop();
}, 60000);

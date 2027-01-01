import { expect, it, vi } from 'vitest';
import { valueOf } from '../../../names/value';
import { findPlace } from '../../../../../src/app/measure/routes/places.dev';
import { positionAt } from '../../../../../src/core/physics/frames/coordinates';
import { cameraFocalPx, defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { GroundBody } from '../../../../../src/engine/render/level/system';
import type { Eye } from '../../../../../src/engine/render/level/world';
import { answer, type CrewCall, type CrewNews, type CrewPort } from '../../../../../src/engine/run/jobs/crew';
import { stopWork, supplyWorkers, work } from '../../../../../src/engine/run/jobs';
import { makeForecast } from '../../../../../src/engine/render/frame/foresight';
import { systemJobs } from '../../../../../src/engine/run/worlds/work';
import { webTileJobs, type TileAnswer } from '../../../../../src/engine/simulate/web/work';
import { groundJobs, loadClimateJobs } from '../../../../../src/kinds/land/planet/land/page/work';
import { pageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import { planetPlan } from '../../../../../src/kinds/land/planet/requests';
import { resolveStar } from '../../../../../src/search/distance/far';
import { specOf } from '../../../../../src/search/find/match';
import { FlatBodies } from '../../../../../src/session/bodies';
import { systemFrame } from '../../../../../src/session/star-systems/placement';
import { placed } from '../../../../../src/session/star-systems/scene';
import { systemFrames } from '../../../../../src/engine/simulate/worlds/scene';
import { groundOf } from '../../../../../src/engine/simulate/surface/frame';
import { SIDE } from '../../../../../src/session/things/ground';
import { openAddress } from '../../../../../src/session/workers/address';
import { keyOf } from '../../../../../src/universe/catalogue';
import { NONE } from '../../../../../src/universe/common';
import type { StarSystem } from '../../../../../src/universe/systems/record';

it('replays the same web, star, descent, departure, return and five minutes at rest', async () => {
  const place = valueOf(findPlace('ground')), { seed, where, moment } = place;
  const { opened, sky, near } = valueOf(await openAddress({ at: keyOf(where.galaxy), seed, time: moment }));
  const star = resolveStar(place, sky, NONE)!;
  const run = answer([webTileJobs, systemJobs, { id: planetPlan.id, jobs: { ...groundJobs, ...await loadClimateJobs() } }]);
  vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
  supplyWorkers(() => {
    const port: CrewPort = {
      terminate() {},
      postMessage(message) {
        const call = message as CrewCall | CrewNews;
        if ('topic' in call) return;
        queueMicrotask(() => port.onmessage?.({ data: run(call).reply } as MessageEvent));
      },
    };
    return port;
  });
  const replay = async (predict: boolean) => {
    const jobs = work();
    const tile = await jobs.request<TileAnswer>(webTileJobs, 'tile', { ...near.key, seed }, 'screen');
    expect(valueOf(tile).rows.count).toBe(near.rows.count);
    const system = await jobs.request<StarSystem>(systemJobs, 'record', specOf(star), 'screen');
    const frame = systemFrame(system, opened.frames.scene, [...star.at]);
    const scene = placed(system, frame, moment, null, undefined, where.body);
    const sphere = scene.spheres.find(part => part.id === where.body)!;
    expect(sphere.land).toBeDefined();
    const { known } = systemFrames(scene);
    const own = known.find(f => f.id === groundOf(scene, sphere.id))!;
    const frames = { scene: own, known };
    const radiusM = sphere.radiusM, camera = defaultCamera(160, 120);
    camera.mode = 'fly';
    const focalPx = cameraFocalPx(camera);
    const ground = new FlatBodies(() => {}, () => pageMaker(SIDE, jobs)), level = ground.level();
    const forecast = makeForecast();
    const eye = {} as Eye;
    if (predict) {
      ground.begin();
      ground.end([{ scene, frames }], positionAt(frame, [0, 0, frame.radius]));
      await new Promise<void>(resolve => setImmediate(resolve));
    }
    let tick = 0;
    // source: OURS, the same flight told 1.5 and 122 px s of lateness on two loaded runs, so only the flight moves the clock that the work is measured by
    vi.spyOn(performance, 'now').mockImplementation(() => tick * 50);
    const look = async (upM?: number, targetM?: number) => {
      const nowS = tick++ / 20;
      jobs.stamp(nowS * 1000);
      camera.flyPos = [0, 0, radiusM + (upM ?? 0)];
      camera.goToFlight = targetM === undefined ? null : {
        startPos: camera.flyPos, endPos: [0, 0, radiusM + targetM], targetPos: [0, 0, 0],
        startQuat: camera.flyQuat!, endQuat: camera.flyQuat!, elapsedSec: 0, durationSec: 1, startBankRad: 0,
      };
      ground.begin(predict && targetM !== undefined ? forecast.next(camera, frames, nowS, true) : []);
      const scene = new FlatScene();
      const at = { address: own.id, sphere, own, view: {
        eye: [0, 0, camera.flyPos[2] / 1000], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
        widthPx: camera.width, heightPx: camera.height, focalPx,
      } } as GroundBody;
      const cells = upM === undefined ? [] : [...level.here(at, eye)];
      for (const cell of cells) {
        const { errorM, distanceM } = cell.patch;
        level.flat(cell, eye, scene, 0, errorM * focalPx / distanceM);
      }
      ground.end();
      jobs.shown();
      await new Promise<void>(resolve => setImmediate(resolve));
      expect(ground.faults).toEqual([]);
      // source: OURS, a page keeps its place in the list as long as it is shown, so after a return the same pages may stand in another order
      return new Map(cells.map(cell => [JSON.stringify(cell.patch.name), cell.ground.page(cell.patch)?.rows]));
    };
    const landingM = place.view.kind === 'ground' ? place.view.altitudeM : NaN;
    for (const up of [radiusM, radiusM / 10, radiusM / 100, radiusM / 1000])
      for (let i = 0; i < 6; i++) await look(up, landingM);
    for (let i = 0; i < 40 || i < 4000 && (ground.passing || ground.late > 0); i++) await look(landingM);
    const first = await look(landingM);
    expect(first.size).toBeGreaterThan(6);
    expect(ground.late).toBe(0);
    const made = jobs.count.made;
    await look();
    await look(landingM);
    for (let i = 0; i < 4000 && ground.passing; i++) await look(landingM);
    expect(await look(landingM)).toEqual(first);
    const again = jobs.count.made - made;
    jobs.stamp(300000 + tick * 50);
    expect(again).toBe(0);
    expect(jobs.list()).toEqual([]);
    expect(jobs.active).toBe(0);
    expect(jobs.count.made).toBe(made);
    const { makers, latePxS, hits, guesses, used, memory } = jobs.status().ahead;
    if (predict) expect(hits).toBeGreaterThanOrEqual(6);
    expect(memory?.returns).toBe(1);
    const bytes = makers.reduce((total, row) => total + row.bytes, 0);
    console.log({ seed, number: place.number, predict, made, again, hits, returns: memory?.returns, bytes, heldBytes: memory?.bytes, guesses, used, latePxS });
    stopWork();
    return { first, latePxS, used };
  };
  try {
    const before = await replay(false), after = await replay(true);
    expect(after.first).toEqual(before.first);
    expect(after.used).toBeGreaterThan(0);
    expect(after.latePxS).toBeLessThan(before.latePxS);
  } finally { vi.restoreAllMocks(); stopWork(); vi.unstubAllGlobals(); }
});

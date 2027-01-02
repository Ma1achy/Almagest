import { expect, it } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { BareRenderer } from '../../../../../src/engine/render/frame/render.gpu';
import { makeForecast } from '../../../../../src/engine/render/frame/foresight';
import type { BareRequest } from '../../../../../src/engine/render/frame/choice';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';

it('sends the chosen arrival and motion in cloneable frames without advancing the eye', () => {
  const camera = defaultCamera();
  camera.mode = 'fly';
  camera.flyPos = [1, 2, 3];
  camera.flyVel = [1, 0, 0];
  camera.goToFlight = { startPos: camera.flyPos, endPos: [9, 2, 3], targetPos: [10, 2, 3],
    startQuat: [0, 0, 0, 1], endQuat: [0, 1, 0, 0], startBankRad: 0, elapsedSec: 1, durationSec: 3 };
  const scene = universeFrame(), requests: BareRequest[] = [];
  const host = { see: () => false, picture: { needs: () => false, laidRows: () => 0 }, view: { nowS: 0 }, light: { observe: () => false } };
  const worker = { postMessage: (request: BareRequest) => requests.push(structuredClone(request)), terminate() {} };
  const renderer = new BareRenderer(host as never, {} as never, { worker: () => worker } as never, {} as never);
  renderer.render({ camera, address: scene.id, debug: DEBUG, clock: { now: 0n },
    flightFrames: () => ({ scene, known: [], near: [{ frame: scene, least: 0, way: () => 0 }] }) }, false, 1000);
  const views = requests[0]!.ahead!;
  expect(views).toBeDefined();
  expect(views[0]).toMatchObject({ chosen: true, inS: 2, camera: { flyPos: [9, 2, 3], flyQuat: [0, 1, 0, 0] } });
  expect(views[1]!.camera.flyPos![0]).toBeCloseTo(1 + views[1]!.inS);
  expect(camera.flyPos).toEqual([1, 2, 3]);
  renderer.destroy();
});

it('keeps a hand for visible work even for short guesses', async () => {
  const { Jobs } = await import('../../../../../src/engine/run/jobs/queue');
  const calls: unknown[] = [];
  const jobs = new Jobs({ size: 2, ahead: () => true, run: (_id, _job, data) => {
    calls.push(data);
    return new Promise(() => {});
  }, stop() {} });
  const source = { id: 'land', jobs: { patch: { estimateMs: 2, run: () => ({}) } } };
  for (let i = 0; i < 5; i++) jobs.ask(source, 'patch', i, 0);
  jobs.begin(source);
  expect(calls).toHaveLength(1);
  jobs.ask(source, 'patch', 6, 5);
  jobs.begin(source);
  expect(calls).toEqual([0, 6]);
  jobs.stop();
});

it('uses measured work for an orbit forecast, with no stale motion after a jump', async () => {
  const camera = defaultCamera(), frames = { scene: universeFrame(), known: [] };
  const forecast = makeForecast();
  expect(forecast.next(camera, frames, 0, true)).toEqual([]);
  camera.azDeg += 1;
  const [view] = forecast.next(camera, frames, .1, true, 150);
  expect(view?.inS).toBeCloseTo(.3);
  expect(view?.camera.azDeg).toBeCloseTo(camera.azDeg + 3);
  camera.inclDeg += 90;
  expect(forecast.next(camera, frames, .2, true, 150)).toEqual([]);
});

it('limits a planned step by the measured time to make the next level and keeps free motion separate', async () => {
  const { plannedStepS } = await import('../../../../../src/engine/run/level/forecast');
  expect(plannedStepS(.06, .1, 200)).toBeCloseTo(.02);
  expect(plannedStepS(.06, .5, 200)).toBe(.06);
  expect(plannedStepS(.06, .1, undefined)).toBe(.06);
});

it('sends a cloneable route and a rested search address with the forecast', () => {
  const camera = defaultCamera(), scene = universeFrame();
  const requests: BareRequest[] = [];
  const host = { see: () => false, picture: { needs: () => false, laidRows: () => 0 }, view: { nowS: 0 }, light: { observe: () => false } };
  const frames = { scene, known: [], near: [{ frame: scene, least: 0, way: () => 0 }] };
  const route = [{ camera, frames, inS: 1 }];
  const address = '10/273/448/247/0>8/12/3/0/17>A1';
  for (const dwellMs of [199, 200]) {
    const worker = { postMessage: (request: BareRequest) => requests.push(structuredClone(request)), terminate() {} };
    const renderer = new BareRenderer(host as never, {} as never, { worker: () => worker } as never, {} as never);
    renderer.render({ camera, address: scene.id, debug: DEBUG, clock: { now: 0n },
      forecast: { route, search: { address, dwellMs } }, flightFrames: () => frames }, false, 1000);
    renderer.destroy();
  }
  expect(requests[0]).not.toHaveProperty('search');
  expect(requests[1]).toMatchObject({ search: address, ahead: [{ inS: 1, chosen: true }] });
});

import { afterEach, expect, it, vi } from 'vitest';
import { flightLens } from '../../../../src/engine/render/camera/flight/field-of-view';
import { facingRows } from '../../../../src/engine/render/camera/flight/orientation';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import type { BareMessage, WebOpening } from '../../../../src/engine/render/frame/choice';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { workerCrew, type CrewPort } from '../../../../src/engine/run/jobs/crew';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { groundPage } from '../../../../src/kinds/land/planet/requests';
import type { BareSession } from '../../../../src/session/index';
import { BareTravel } from '../../../../src/session/flight/travel';
import { designNamed } from '../../../../src/session/worlds/design/index';
import { NONE } from '../../../../src/universe/common';
import { frameWorker } from './worker';

afterEach(() => { vi.unstubAllGlobals(); });

it('draws the first ground of an arrival after its form and the pages of the path alone, then makes each sheet in one piece', async () => {
  const done: string[] = [], begun = new Set<number>();
  let going = false, mostBegun = 0;
  const { next, ask } = await frameWorker({ at: null, seed: 21 }, ({ id, source }) =>
    source === 'planet' ? undefined : Promise.resolve({ id, error: 'Only the ground is asked for here' }));
  const port = (globalThis.Worker as unknown as { prototype: { postMessage(call: { id: number; job?: string; source?: string }): void } }).prototype;
  const { postMessage } = port, names = new Map<number, string>(), heard = new WeakSet<object>();
  port.postMessage = function (call) {
    if (call.job) names.set(call.id, call.source + '/' + call.job);
    const worker = this as unknown as { onmessage(event: { data: { id: number; paused?: true } }): void };
    if (!heard.has(worker)) {
      heard.add(worker);
      const { onmessage } = worker;
      worker.onmessage = event => {
        const { id, paused } = event.data, name = names.get(id);
        if (going && name?.startsWith('planet/')) {
          if (!paused) done.push(name);
          if (name === 'planet/relief') paused ? begun.add(id) : begun.delete(id);
          mostBegun = Math.max(mostBegun, begun.size);
        }
        onmessage.call(worker, event);
      };
    }
    postMessage.call(this, call);
  };
  const { webOpened } = await next((m): m is BareMessage & { webOpened: WebOpening } => 'webOpened' in m);
  const camera = defaultCamera(480, 270), debug = { ...DEBUG, system: 'bare' };
  const see = (frames: WebOpening['frames'], bodies: BareTravel['stars']['scene'] = null) =>
    ask({ address: '', debug, time: 0n, camera, frames, bodies, viewChanged: true, nowS: performance.now() / 1000 });
  await see(webOpened.frames);
  const session = { camera, clock: { now: 0n }, params: undefined, address: '', gpu: { bodies: null }, travel: undefined as BareTravel | undefined,
    flightFrames: () => session.travel?.flightFrames() ?? webOpened.frames, markDirty() {}, anticipate() {}, notice() {}, axesNear: () => new Promise(() => {}) };
  const travel = session.travel = new BareTravel(session as unknown as BareSession, 21, webOpened.frames);
  const { look } = designNamed('kind-w-europa-ridges')!.scene, host = travel.openDesign(designNamed('kind-w-europa-ridges')!);
  Object.assign(camera, flightLens(camera, look!.fov));
  travel.put({ at: look!.eye, rows: facingRows(look!.fwd, look!.up).flat() }, host.frame!);
  going = true;
  const frame = () => see(travel.flightFrames(), travel.stars.scene);
  let answer = await frame();
  while (!answer.patches) answer = await frame();
  const first = done.slice();
  expect(first[0]).toBe('planet/form');
  expect(new Set(first)).toEqual(new Set(['planet/form', 'planet/patch']));
  while (done.filter(name => name === 'planet/relief').length < 30) await frame();
  expect(done.indexOf('planet/relief'), 'the whole path comes before the first sheet').toBeGreaterThan(20);
  expect(mostBegun, 'a sheet is made in one piece, for between two the hand waits for the frame worker').toBe(0);
  (await import('../../../../src/engine/run/jobs/index')).stopWork();
}, 120000);

it('shares the pages close to the ground of a seeded planet among all hands', async () => {
  const busy = new Set<object>(), HANDS = 4;
  const jobs = new Jobs(workerCrew(() => {
    const port: CrewPort = { postMessage(message: object) { if ('job' in message) busy.add(port); }, terminate() {} };
    queueMicrotask(() => port.onmessage?.({ data: { id: 0, ready: true } } as MessageEvent));
    return port;
  }, HANDS));
  const district = { universe: { seed: 1, how: NONE }, address: '10/35/-9/-16/0>9/0/1/1/69>A1', ticks: '0' };
  const land = { seed: 1, oldestGyr: 3.9, gravity: 9 };
  for (let i = 0; i < 64; i++) void groundPage(jobs, { land, radiusM: 5e6, face: 0, level: 14, i: 2 * i, j: 0, side: 4, district }, 'screen', undefined, () => 9).catch(() => {});
  await new Promise(resolve => { setTimeout(resolve, 20); });
  expect(busy.size).toBeGreaterThanOrEqual(0.75 * HANDS);
  jobs.stop();
});

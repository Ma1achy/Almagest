import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../src/engine/run/config/debug-overlay';
import { workerCrew, type CrewCall } from '../../../src/engine/run/jobs/crew';
import { Jobs } from '../../../src/engine/run/jobs/queue';
import { ownerBytes } from '../../../src/engine/run/memory/owner-bytes';
import { BareSelection } from '../../../src/session/selection';
import { openWeb } from '../engine/render/web/open';
import { workerBytes } from '../../../src/session/workers/bytes.dev';
import { flightFrames } from '../../../src/universe/time/scene-frames';

it('counts reserved buffers once across owners, subarrays, maps and cycles', () => {
  const data = new Float64Array(100), map = new Map<unknown, unknown>();
  map.set(data, [map, data, new Uint32Array(1)]);
  expect(ownerBytes({ first: data.subarray(1, 3), second: map })).toEqual({ first: 800, second: 4 });
});

it('asks each active maker for its own maps and worlds only on a memory reading', async () => {
  const calls: CrewCall[][] = [];
  const crew = workerCrew(() => {
    const sent: CrewCall[] = [];
    const index = calls.push(sent);
    const worker = {
      onmessage: (_event: unknown) => {},
      postMessage(message: CrewCall) {
        if (!message.source) return;
        sent.push(message);
        const made = message.job === 'held' ? { maps: 100 * index, worlds: index } : {};
        queueMicrotask(() => worker.onmessage({ data: { id: message.id, made } }));
      },
      terminate() {},
    };
    return worker as unknown as Worker;
  }, 2);
  const jobs = new Jobs(crew);
  expect(await workerBytes(jobs)).toEqual({});
  expect(calls).toHaveLength(0);
  const data = new Float32Array(5);
  crew.know!('maps', 'first', data);
  const active = [crew.run('kind', 'make', data, 0), crew.run('kind', 'make', data, 0)];
  expect(ownerBytes({ crew })).toEqual({ crew: data.byteLength });
  await Promise.all(active);
  expect(calls.map(s => s.length)).toEqual([1, 1]);
  expect(await workerBytes(jobs)).toEqual({ 'worker 1 maps': 100, 'worker 1 worlds': 1, 'worker 2 maps': 200, 'worker 2 worlds': 2 });
  expect(calls.map(s => s.map(c => c.job))).toEqual([['make', 'held'], ['make', 'held']]);
  crew.stop();
  expect(ownerBytes({ crew })).toEqual({ crew: 0 });
});

it('reuses the worker choices, spaces and all packed rows on a still frame, but honours a wake', () => {
  const universe = openWeb();
  const world = new BareSelection(undefined, undefined, undefined, universe);
  const request = { time: 0n, camera: defaultCamera(), frames: flightFrames(1), address: 'home',
    viewChanged: false, debug: { ...DEBUG } };
  const first = world.answer({ ...request, viewChanged: true }).result;
  const clear = vi.spyOn(world.out, 'clear');
  const second = world.answer(request);
  expect(second.result.reading.choices).toBe(first.reading.choices);
  expect(second.result.spaces).toBe(first.spaces);
  expect(second.result.reading.allocatedRowBytes).toBe(0);
  expect(second.transfer).toEqual([]);
  expect(clear).not.toHaveBeenCalled();
  expect(world.memory()).toMatchObject({ universe: ownerBytes({ universe: universe.held }).universe, bodies: 0, crew: 0, things: 0, ground: 0 });
  expect(world.memory().workerRows).toBeGreaterThan(first.reading.bytes);
  world.answer({ ...request, wake: true });
  expect(clear).toHaveBeenCalledOnce();
});

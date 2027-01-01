import { afterEach, expect, it, vi } from 'vitest';
import { recovery } from '../../../../src/app/storage/recovery';
import type { BareMessage, BareRequest } from '../../../../src/engine/render/frame/choice';
import { BareSession } from '../../../../src/session/index';
import { openAddress, type Destination } from '../../../../src/session/workers/address';
import { addressRow, keyOf } from '../../../../src/universe/rows';
import { steps } from '../../../../src/universe/time/clock';
import { simulateFrames } from '../../engine/render/gpu/frames';
import { mockGpuDevice } from '../../helpers/gpu';
import { stubRecordingWorker } from '../../helpers/worker';
import { valueOf } from '../../names/value';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('keeps a visit in a different galaxy and sends its system to the same worker after device loss', async () => {
  vi.useFakeTimers();
  simulateFrames();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { canvas, device, requestAdapter } = mockGpuDevice();
  const firstAdapter = await requestAdapter();
  const replacement = mockGpuDevice();
  replacement.requestAdapter.mockResolvedValueOnce(firstAdapter);
  let lose!: (info: GPUDeviceLostInfo) => void;
  Object.defineProperty(device, 'lost', { value: new Promise<GPUDeviceLostInfo>(resolve => { lose = resolve; }) });
  const worker = stubRecordingWorker<Destination | BareRequest, BareMessage>();
  const destination = { at: null, seed: 1 };
  const initial = valueOf(await openAddress(destination));
  const address = Array.from({ length: initial.near.rows.count }, (_, i) => keyOf(addressRow(initial.near.rows, i)))
    .find(key => key !== initial.opened.address)!;
  const { opened } = valueOf(await openAddress({ ...destination, at: address }));
  const session = new BareSession(canvas, destination, () => {}, recovery(undefined));
  await session.gpu.connect();
  const original = worker.latest()!;
  worker.deliver({ opened: initial.opened });
  session.orbitIn({ frame: opened.frames.scene, params: opened.params });
  const travel = await session.visit();
  travel.stars.open({ seed: 101, mass: 1, age: 4.6, metals: 0, at: [.1, .2, .3], star: true });
  expect(travel.go('')).toBe(true);
  const time = steps(32);
  session.clock.now = time;
  travel.syncClock();
  const frames = session.flightFrames();
  const system = travel.stars.system;
  const camera = structuredClone(session.camera);

  lose({ reason: 'destroyed', message: 'Device lost in test' } as GPUDeviceLostInfo);
  await vi.advanceTimersByTimeAsync(500);
  expect(session.gpu.phase).toBe('ready');
  expect(session.address).toBe(address);
  expect(session.travel).toBe(travel);
  expect(travel.stars.system).toBe(system);
  expect(session.flightFrames()).toBe(frames);
  expect(session.camera).toEqual(camera);

  expect(worker.latest()).toBe(original);
  expect(original.terminate).not.toHaveBeenCalled();
  expect(worker.sent).toStrictEqual([{ ...destination, time: 0n, mode: 'everywhere', stoppedAt: undefined }]);
  session.frame(camera.width, camera.height);
  expect(worker.sent).toHaveLength(2);

  expect(worker.sent.at(-1)).toMatchObject({
    address, time, afresh: true, viewChanged: true, frames: { scene: frames.scene, known: frames.known }, systemRecords: new Map([[travel.stars.frame!.id, system]]),
  });
  session.gpu.close();
  expect(original.terminate).toHaveBeenCalledOnce();
});

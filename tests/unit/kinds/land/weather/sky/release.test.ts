import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../../../src/core/result';
import { COPY_BYTES } from '../../../../../../src/engine/render/memory/room';
import { MatterBuffers } from '../../../../../../src/engine/render/picture/matter-stage.gpu';
import { PointPlaces } from '../../../../../../src/engine/render/picture/point-places';
import { SkyWork } from '../../../../../../src/engine/render/picture/sky-work.gpu';
import { VolumeStore } from '../../../../../../src/engine/render/picture/volume-store';
import { recording } from '../../../../helpers/gpu';

afterEach(() => vi.unstubAllGlobals());

it('holds a released sky through the last part of its picture copy and queue completion', async () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4 });
  const events: string[] = [];
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const device = recording<GPUDevice>({
    features: new Set(),
    createBuffer: ({ size }: GPUBufferDescriptor) => ({ size, destroy() {} }),
    createCommandEncoder: () => ({ copyBufferToBuffer() {}, finish() {} }),
    queue: { writeBuffer() {}, submit() { events.push('copy'); }, onSubmittedWorkDone() { events.push('wait'); return pending; } },
  });
  const work = new SkyWork(device), buffers = new MatterBuffers(device);
  const size = COPY_BYTES * 2, sky = recording<GPUBuffer>({ size, destroy() { events.push('destroy'); } });
  const result = await work.lay(async () => async (_, __, page) => {
    page(sky, 0);
    return succeeded(sky);
  }, 7, {}, new AbortController().signal, () => {});
  expect(result.ok).toBe(true);
  const volumes = new VolumeStore(), points = new PointPlaces(16), index = new Uint32Array(4);
  points.arrange([], 10);
  volumes.staged = true;
  volumes.place({ key: 'sky', sky: true, revision: 0, data: new Float32Array(), room: size / 16,
    source: { id: 7, firstWord: 0, words: size / 4 } });
  buffers.skyWork = () => work;
  buffers.begin(points, volumes, index, 1 << 27);
  expect(buffers.send(points, volumes, index, Infinity)).toBe(false);
  work.release(7);
  work.release(7);
  expect(events).toEqual(['copy']);
  expect(buffers.send(points, volumes, index, Infinity)).toBe(true);
  buffers.settle(points, volumes);
  expect(events).toEqual(['copy', 'copy', 'wait']);
  finish();
  await pending;
  await Promise.resolve();
  work.destroy();
  buffers.destroy();
  expect(events).toEqual(['copy', 'copy', 'wait', 'destroy']);
});

it('keeps a published sheet available to a later picture after the rest of its job is cancelled', async () => {
  let destroyed = 0;
  const device = recording<GPUDevice>({ features: new Set(), queue: { onSubmittedWorkDone: async () => {} } });
  const work = new SkyWork(device), controller = new AbortController();
  const sky = recording<GPUBuffer>({ destroy() { destroyed++; } });
  const result = await work.lay(async () => async (_, __, page) => {
    page(sky, 0);
    return succeeded(sky);
  }, 8, {}, controller.signal, () => controller.abort());
  expect(result.ok).toBe(false);
  const after: (() => void)[] = [];
  expect(work.get(8, after)).toBe(sky);
  work.release(8);
  expect(destroyed).toBe(0);
  for (const done of after) done();
  await Promise.resolve();
  await Promise.resolve();
  expect(destroyed).toBe(1);
  work.destroy();
});

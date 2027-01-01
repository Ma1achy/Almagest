import { expect, it } from 'vitest';
import { VolumeMeasures } from '../../../src/engine/render/picture/volume-measures.gpu';
import { MEASURE_BLEND_FRAMES } from '../../../src/engine/render/picture/work-bounds';
import { keepingDevice } from './device.mjs';

it('tracks buffer mapState, slices mapped ranges and lets VolumeMeasures finish on the twin device', async () => {
  const { device, gpu } = keepingDevice();
  const adapter = await gpu.requestAdapter();
  expect(device.adapterInfo).toEqual(adapter.info);

  const created = device.createBuffer({ size: 16, usage: 0, mappedAtCreation: true });
  expect(created.mapState).toBe('mapped');
  new Float32Array(created.getMappedRange()).set([1, 2, 3, 4]);
  created.unmap();
  expect(created.mapState).toBe('unmapped');
  const pending = created.mapAsync();
  expect(created.mapState).toBe('pending');
  await pending;
  expect(created.mapState).toBe('mapped');
  expect(Array.from(new Float32Array(created.getMappedRange(4, 8)))).toEqual([2, 3]);
  created.unmap();
  expect(created.mapState).toBe('unmapped');

  globalThis.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, STORAGE: 128, QUERY_RESOLVE: 512 };
  globalThis.GPUMapMode ??= { READ: 1, WRITE: 2 };
  let woke = 0;
  const blockData = new Float32Array(8);
  const block = {
    key: 'gal/colour',
    revision: 1,
    data: blockData,
    learn(answer) { blockData.set([answer[0], answer[1], answer[2], 1], 4); },
  };
  const volumes = {
    block: key => (key === block.key ? block : undefined),
    first: () => 0,
    renewed: () => false,
  };
  const store = device.createBuffer({ size: 128, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  const matter = { customBlocks: [{ hookId: 1, keys: ['gal/matter', 'gal/colour', 'gal/tree'] }] };
  const pipes = { layout: {}, of: [{}, {}, {}] };
  const measures = new VolumeMeasures(device, pipes, [{ hookId: 1, pieces: 1, groups: 1, knownFloat: 7, answerFloat: 0 }], () => { woke++; });

  expect(measures.waiting(matter, volumes)).toBe(true);
  for (let i = 0; i < 1 + MEASURE_BLEND_FRAMES; i++) {
    const encoder = device.createCommandEncoder();
    measures.encode(encoder, matter, volumes, store);
    device.queue.submit([encoder.finish()]);
    measures.submitted();
  }
  await new Promise(resolve => setImmediate(resolve));
  expect(measures.finished).toBe(1);
  expect(measures.waiting(matter, volumes)).toBe(false);
  expect(blockData[7]).toBe(1);
  expect(woke).toBe(1);
});

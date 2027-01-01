import { beforeAll, expect, it } from 'vitest';
import { VolumeFills } from '../../../../../src/engine/render/picture/volume-fills.gpu';
import { VolumeStore, type VolumeBlock } from '../../../../../src/engine/render/picture/volume-store';
import type { PackedMatter } from '../../../../../src/engine/render/picture/pack';

beforeAll(() => { Object.assign(globalThis, { GPUBufferUsage: { UNIFORM: 1, COPY_DST: 2, STORAGE: 4 }, GPUShaderStage: { COMPUTE: 4 } }); });

const steps = ['grid', 'gather', 'gather', 'bands', 'known'].map((entry, first) => ({ entry, first, order: 0, groups: 2 }));

it('fills a table one step a frame, again from its bands for other bands, and whole when its place was lost', async () => {
  const asked: string[] = [];
  const device = {
    queue: { writeBuffer() {} }, createBuffer: ({ size }: { size: number }) => ({ size, destroy() {} }), createBindGroup: () => ({}), createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}), createShaderModule: () => ({}), createComputePipelineAsync: ({ compute }: { compute: { entryPoint: string } }) => Promise.resolve(compute.entryPoint),
  } as unknown as GPUDevice;
  const encoder = { beginComputePass: () => ({ setBindGroup() {}, setPipeline: (pipe: string) => { asked.push(pipe); }, dispatchWorkgroups() {}, end() {} }) } as unknown as GPUCommandEncoder;
  const fills = new VolumeFills(device, [{ hookId: 1, modules: [], workBytes: 64, steps, bandsFrom: 3 }], () => {}), volumes = new VolumeStore();
  const matter = { customBlocks: [{ hookId: 1, keys: ['matter', 'colour', 'tree'] }] } as unknown as PackedMatter;
  const fill = async (revision: number, store: GPUBuffer, room: number | undefined = 40) => {
    const blocks: VolumeBlock[] = [{ key: 'matter', revision: 0, data: new Float32Array(16) }, { key: 'colour', revision, data: new Float32Array(16), room }];
    volumes.begin(); for (const block of blocks) volumes.place(block); volumes.end();
    asked.length = 0;
    for (let i = 0; i < 40 && fills.waiting(matter, volumes, store); i++) { fills.encode(encoder, matter, volumes, store); await new Promise(done => setTimeout(done, 0)); }
    return [...asked];
  };
  const first = {} as GPUBuffer, whole = steps.map(({ entry }) => entry);
  expect(await fill(0, first)).toEqual(whole);
  expect(await fill(0, first)).toEqual([]);
  expect(await fill(1, first)).toEqual(['bands', 'known']);
  expect(await fill(1, {} as GPUBuffer)).toEqual(['bands', 'known']);
  expect(fills.finished).toBe(3);
  fills.moved(first);
  expect(await fill(1, first)).toEqual([]);
  fills.moved(undefined);
  expect(fills.done('colour')).toBe(false);
  expect(await fill(1, first)).toEqual(['bands', 'known']);
  volumes.begin(); volumes.end();
  expect(fills.waiting(matter, volumes, first)).toBe(false);
});

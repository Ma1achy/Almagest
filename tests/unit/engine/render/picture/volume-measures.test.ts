import { beforeAll, expect, it } from 'vitest';
import { galaxyPart, GALAXY_HOOK } from '../../../../../src/engine/render/volume/galaxies/part';
import { GalaxyColour } from '../../../../../src/engine/render/volume/galaxies/layout';
import escape from '../../../../../src/engine/render/volume/galaxies/shaders/escape.wgsl?raw';
import { VolumeMeasures } from '../../../../../src/engine/render/picture/volume-measures.gpu';
import { VolumeStore, type VolumeBlock } from '../../../../../src/engine/render/picture/volume-store';
import type { PackedMatter } from '../../../../../src/engine/render/picture/pack';
import { MEASURE_STEPS, MAX_MEASURE_STEPS_PER_DISPATCH, MAX_MEASURE_STEPS_PER_INVOCATION, MEASURE_BLEND_FRAMES } from '../../../../../src/engine/render/picture/work-bounds';

const measure = galaxyPart.measure!;
beforeAll(() => { Object.assign(globalThis, { GPUBufferUsage: { UNIFORM: 1, COPY_DST: 2, MAP_READ: 4 }, GPUMapMode: { READ: 1 } }); });

it('keeps every piece of a volume measure under its counted bound', () => {
  const entry = escape.slice(escape.indexOf(`fn ${measure.piece}(`)), body = entry.slice(0, entry.indexOf('\n}\n'));
  expect(escape).toContain(`@compute @workgroup_size(64) fn ${measure.piece}(`);
  expect(body.match(/galEscapeRay\(/g)).toHaveLength(measure.raysEach);
  expect(body.slice(0, body.indexOf('galEscapeRay(')).includes('for')).toBe(false);
  expect(measure.raysEach * MEASURE_STEPS).toBeLessThanOrEqual(MAX_MEASURE_STEPS_PER_INVOCATION);
  expect(64 * measure.groups * measure.raysEach * MEASURE_STEPS).toBeLessThanOrEqual(MAX_MEASURE_STEPS_PER_DISPATCH);
  expect(measure.pieces * measure.groups).toBe(Number(/GAL_ESCAPE_HANDS: u32 = (\d+)u/.exec(escape)![1]));
  expect(measure.groups).toBe(Number(/GAL_ESCAPE_GROUPS: u32 = (\d+)u/.exec(escape)![1]));
});

it('measures a galaxy one piece a frame, eases to the answer and keeps it', async () => {
  const share = Float32Array.of(.7, .6, .5, 1), asked: string[] = [], frames: number[][] = [], words: number[] = [];
  const device = {
    queue: { writeBuffer: (_: unknown, __: number, data: Uint32Array) => { words.push(data[3]!); } },
    createBuffer: ({ size }: { size: number }) => ({ size, mapState: 'unmapped', mapAsync: () => Promise.resolve(), getMappedRange: () => share.buffer, unmap() {}, destroy() {} }),
    createBindGroup: () => ({}),
  } as unknown as GPUDevice;
  const encoder = { beginComputePass: () => { const groups: number[] = []; frames.push(groups); return { setBindGroup() {}, setPipeline: (pipe: string) => { asked.push(pipe); }, dispatchWorkgroups: (x: number) => { groups.push(x); }, end() {} }; }, copyBufferToBuffer() {} } as unknown as GPUCommandEncoder;
  const measures = new VolumeMeasures(device, {} as GPUBindGroupLayout, [{ hookId: GALAXY_HOOK, ...measure }], () => {});
  const store = new VolumeStore(), data = new Float32Array(4 * GalaxyColour.rows), colour: VolumeBlock = { key: 'colour', revision: 0, data, learn: answer => data.set(answer, measure.answerFloat) };
  const blocks: VolumeBlock[] = [{ key: 'matter', revision: 0, data: new Float32Array(4) }, colour, { key: 'tree', revision: 0, data: new Float32Array(4) }];
  const visit = () => { store.begin(); for (const block of blocks) store.place(block); store.end(); return [...store.writes()].length; };
  const matter = { customBlocks: [{ hookId: GALAXY_HOOK, keys: blocks.map(({ key }) => key) }] } as unknown as PackedMatter;
  expect(visit()).toBeGreaterThan(0);
  expect(measures.waiting(matter, store), 'its programs are not made yet').toBe(false);
  measures.opened(['piece', 'sum', 'blend'] as never);
  let turns = 0;
  for (; measures.waiting(matter, store) && turns < 100; turns++) {
    measures.encode(encoder, matter, store, {} as GPUBuffer);
    measures.submitted();
    await new Promise(done => setTimeout(done, 0));
  }
  expect(turns).toBe(measure.pieces + MEASURE_BLEND_FRAMES);
  expect(frames).toHaveLength(turns);
  expect(Math.max(...frames.flat())).toBeLessThanOrEqual(measure.groups);
  expect(asked.filter(pipe => pipe === 'sum')).toHaveLength(1);
  expect(words.slice(0, measure.pieces)).toEqual(Array.from({ length: measure.pieces }, (_, i) => i));
  expect(words.slice(measure.pieces)).toEqual(Array.from({ length: MEASURE_BLEND_FRAMES }, (_, i) => MEASURE_BLEND_FRAMES - i));
  expect(measures.finished).toBe(1);
  expect(data[measure.knownFloat]).toBe(1);
  for (let frame = 0; frame < 2; frame++) { store.begin(); store.end(); }
  expect(visit(), 'two frames away and back sends nothing again').toBe(0);
  expect(measures.waiting(matter, store)).toBe(false);
});

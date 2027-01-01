import { expect, it, vi } from 'vitest';
import { Passing } from '../../../../../src/engine/run/level/passing';
import { mockGpuDevice } from '../../../helpers/gpu';
import { able, runNative } from '../../../helpers/native';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { gatherSoil } from '../../../../../src/engine/render/frame/soil';
import type { FrameReading } from '../../../../../src/engine/render/level/world';
import { GROUND_SIDE, HEADER, RELIEF_AT, SOIL_WORDS } from '../../../../../src/engine/render/matter/surface/soil';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { ThingHits, thingHitsCode } from '../../../../../src/engine/render/things/hits/pass.gpu';
import { RELIEF_WORDS } from '../../../../../src/engine/render/ground/relief';
import { BLOCK_SIDE } from '../../../../../src/engine/render/ground/bounds';
import { succeeded } from '../../../../../src/core/result';
import { Waves, WAVES_APART_S } from '../../../../../src/engine/run/level/waves';
import { valueOf } from '../../../names/value';

it('propagates a late summit to its ancestor blocks and retracts it without sending unchanged pages', () => {
  const scene = new FlatScene(), received = new FlatScene();
  const made = [0, 1, 2].map(level => ({
    address: '10/273/448/247/0>8/12/3/0/17>A1>ground 0/' + level + '/' + (2 ** level - 1) + '/0',
    level: 'ground', ends: [96 * (level + 1)],
    page: { tile: { face: 0, level, i: 2 ** level - 1, j: 0 }, radiusM: 1, pointsM: Array.from({ length: (GROUND_SIDE + 1) ** 2 }, () => [1, 0, 0]), names: ['dust'], detailShare: .5,
      rows: new Uint32Array(SOIL_WORDS - HEADER), relief: new Float32Array(RELIEF_WORDS) },
  }));
  made[2]!.page.relief[1] = made[2]!.page.relief[5] = 42;
  const send = () => {
    scene.clear();
    gatherSoil({ made, bytes: 0 } as unknown as FrameReading, scene);
    const edits = scene.take([]);
    received.apply({ spaces: [], edits });
    return edits;
  };
  send();
  expect(received.soil.words[RELIEF_AT]).toBe(1);
  expect(received.soil.floats[RELIEF_AT + 1]).toBe(.5);
  expect(received.relief.floats[1]).toBe(42);
  expect(received.relief.floats[5 + 3 * BLOCK_SIDE]).toBe(42);
  expect(made[0]!.page.relief[1]).toBe(0);
  expect(send().some(Boolean)).toBe(false);
  made.pop();
  send();
  expect(received.relief.floats[1]).toBe(0);
});

it('scissors each ground strip and joins it once at the same row', () => {
  const { device, encoder, write } = mockGpuDevice();
  Object.assign(device.limits, { minUniformBufferOffsetAlignment: 256 });
  const scissor = vi.fn(), dispatch = vi.fn();
  Object.assign(encoder.beginRenderPass(), { setScissorRect: scissor });
  Object.assign(encoder, { clearBuffer: vi.fn(), beginComputePass: () => ({
    setPipeline: vi.fn(), setBindGroup: vi.fn(), dispatchWorkgroups: dispatch, end: vi.fn(),
  }) });
  const hits = new ThingHits(device, succeeded({ getBindGroupLayout: () => ({}) } as unknown as GPUComputePipeline));
  const target = { width: 2048, height: 257, buffer: {} as GPUBuffer, strideFloats: 20 as const, markWritten: vi.fn() };
  const sent = hits.encode({ target, encoder: encoder as unknown as GPUCommandEncoder }, false, visibleBands, () => 1, 'ground');
  expect(sent).toEqual(succeeded(undefined));
  // the raster holds 65,536 pixels a pass, the join 262,144 a dispatch
  expect(scissor.mock.calls).toEqual([...Array.from({ length: 16 }, (_, i) => [0, 16 * i, 2048, 16]), [0,256,2048,1]]);
  expect(dispatch.mock.calls).toEqual([[256,16], [256,16], [256,1]]);
  const words = write.mock.calls[0]![2] as Uint32Array;
  expect([words[3], words[67], words[131], words[132]]).toEqual([0,128,256,1]);
  expect(target.markWritten).toHaveBeenCalledOnce();
  hits.destroy();
  vi.unstubAllGlobals();
});

it.runIf(able)('keeps the footprint and matter row of the nearest ground in the opaque grid', () => {
  const code = thingHitsCode.slice(0, thingHitsCode.indexOf('@group')) + `
@group(0) @binding(0) var<storage, read_write> cells: array<PictureHit>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  for (var i = 0u; i < 2u; i++) {
    let shape = vec4u(32767u, 0u, bitcast<u32>(0.25 + f32(i)), bitcast<u32>(4.0 + f32(i)));
    cells[id.x] = nearerGround(cells[id.x], shape, vec4u(0u,0u,0u,17u + i), vec3f(1));
  }
}`;
  const grid = runNative(code, [new Float32Array(20)], 1);
  expect([grid[0], grid[4], grid[11], new Uint32Array(grid.buffer, grid.byteOffset)[15]]).toEqual([4, 1, .25, 17]);
});

it('keeps independent soil palettes pending until the rock faces answer and reuses the packed records', async () => {
  const { rockPages, packRock } = await import('../../../../../src/engine/render/ground/rocks');
  const { ROCK_AT, ROCK_WORDS } = await import('../../../../../src/engine/render/matter/surface/soil');
  const { rockFaceFromHistory, proofLandformHistories } = await import('../../../../../src/makers/land/terrain/rock-look/records');
  const { soil } = new FlatScene();
  const address = '10/1/2/3/0>4/5/6/0/1>A1';
  const record = rockFaceFromHistory(42, address, proofLandformHistories()[1]!.history);
  expect(record.ok).toBe(true);
  if (!record.ok) return;
  const read = vi.fn(async () => record);
  const waves = new Waves(), apply = rockPages(read, waves);
  const batches = ['dust','shale'].map((name, i) => {
    const facet = soil.next() + HEADER;
    soil.words[facet+4] = 400 + i;
    soil.floats[facet+11] = 10;
    return { address, names: [name], frame: 0, firstPage: i, pages: 1, vertices: 96, ranges: [] };
  });
  const tell = vi.fn();
  await Promise.all(batches.map(batch => new Promise<void>(wake => {
    expect(apply(soil, batch, wake, tell)).toBe(true);
  })));
  for (let i = 1; i <= 4; i++) { waves.frame(new Passing(i / 10)); for (const batch of batches) apply(soil, batch, vi.fn(), tell); }
  for (const batch of batches) {
    expect(apply(soil, batch, vi.fn(), tell)).toBe(false);
    const start = batch.firstPage * SOIL_WORDS + ROCK_AT;
    expect(soil.floats.slice(start, start + ROCK_WORDS)).toEqual(packRock(record.value));
  }
  soil.clean();
  for (const batch of batches) expect(apply(soil, batch, vi.fn(), tell)).toBe(false);
  expect(soil.changed).toBe(false);
  expect(tell).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(2);
});

it('lets late rock grow out of the plain ground, and another rock in its place only once the first has gone', async () => {
  const { rockPages, packRock } = await import('../../../../../src/engine/render/ground/rocks');
  const { ROCK_AT, ROCK_LACKS_AT, ROCK_WORDS, SCREE_AT } = await import('../../../../../src/engine/render/matter/surface/soil');
  const { rockFaceFromHistory, proofLandformHistories } = await import('../../../../../src/makers/land/terrain/rock-look/records');
  const { soil } = new FlatScene(), address = '10/1/2/3/0>4/5/6/0/1>A1', histories = proofLandformHistories();
  const faces = [1, 2].map(i => valueOf(rockFaceFromHistory(42, address, histories[i]!.history))), [first, second] = faces.map(packRock), cells = new Map();
  let face = faces[0]!, nowS = 1;
  const waves = new Waves(), start = soil.next();
  soil.words[start + HEADER + 4] = 400;
  soil.floats[start + HEADER + 11] = 10;
  const batch = { address, names: ['dust'], frame: 0, firstPage: 0, pages: 1, vertices: 96, ranges: [] }, read = async () => succeeded(face);
  const shown = (stamp: string) => {
    waves.frame(new Passing(nowS += .1));
    const waits = rockPages(read, waves, cells, stamp)(soil, batch, () => {}, vi.fn()), words = soil.floats.slice(start + ROCK_AT, start + ROCK_AT + ROCK_WORDS), cover = SCREE_AT - ROCK_AT + 6;
    const whole = words.some(Boolean) ? [first!, second!].findIndex(rock => rock.every((value, i) => i === cover || value === words[i])) : -1;
    return [whole, +(1 - soil.floats[start + ROCK_LACKS_AT]!).toFixed(2), waits];
  };
  const settled = () => new Promise(done => setTimeout(done));
  expect(shown('one')).toEqual([-1, 1, true]);
  await settled();
  expect([0, 1, 2, 3].map(() => shown('one'))).toEqual([[0, .25, true], [0, .5, true], [0, .75, true], [0, 1, false]]);
  face = faces[1]!;
  nowS += WAVES_APART_S;
  expect(shown('two')).toEqual([0, 1, true]);
  await settled();
  expect([0, 1, 2, 3].map(() => shown('two'))).toEqual([[0, .75, true], [0, .5, true], [0, .25, true], [-1, 1, true]]);
  expect([0, 1, 2, 3].map(() => shown('two'))).toEqual([[1, .25, true], [1, .5, true], [1, .75, true], [1, 1, false]]);
});

it('gives each program of the ground a pass of its own, in the order in which one pass drew them', () => {
  const { device, encoder } = mockGpuDevice(), passes: { label: string; clears: boolean; keeps: boolean; row: number; parts: number[] }[] = [];
  Object.assign(device.limits, { minUniformBufferOffsetAlignment: 256 });
  Object.assign(encoder, { clearBuffer: vi.fn(), beginComputePass: () => ({ setPipeline: vi.fn(), setBindGroup: vi.fn(), dispatchWorkgroups: vi.fn(), end: vi.fn() }),
    beginRenderPass: ({ label, colorAttachments, depthStencilAttachment: depth }: GPURenderPassDescriptor) => {
      const made = { label: label!, clears: depth!.depthLoadOp === 'clear' && [...colorAttachments].every(at => at!.loadOp === 'clear'), keeps: depth!.depthStoreOp === 'store', row: 0, parts: [] as number[] };
      passes.push(made);
      return { made, setScissorRect: (_x: number, y: number) => { made.row = y; }, end: vi.fn() };
    } });
  const hits = new ThingHits(device, succeeded({ getBindGroupLayout: () => ({}) } as unknown as GPUComputePipeline));
  const target = { width: 512, height: 128, buffer: {} as GPUBuffer, strideFloats: 20 as const, markWritten: vi.fn() };
  const draw = (pass: GPURenderPassEncoder, part: number) => { (pass as unknown as { made: typeof passes[number] }).made.parts.push(part); return 1; };
  const sent = hits.encode({ target, encoder: encoder as unknown as GPUCommandEncoder }, false, visibleBands, (pass, _, part) => draw(pass, part), 'ground', draw, undefined, undefined, { geometry: 3, hits: 2 });
  expect(sent).toEqual(succeeded(undefined));
  const of = (label: string) => passes.filter(pass => pass.label === label).map(({ row, parts, clears, keeps }) => [row, ...parts, clears, keeps]);
  expect(of('Ground geometry')).toEqual([[0, 0, true, true], [0, 1, false, true], [0, 2, false, true], [64, 0, false, true], [64, 1, false, true], [64, 2, false, false]]);
  expect(of('Solid hits')).toEqual([[0, 0, true, true], [0, 1, false, true], [64, 0, false, true], [64, 1, false, false]]);
});

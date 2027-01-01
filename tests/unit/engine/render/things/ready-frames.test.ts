import { afterEach, expect, it, vi } from 'vitest';
import { mockGpuDevice } from '../../../helpers/gpu';
import { childFrame } from '../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FrameLight } from '../../../../../src/engine/render/debug-picture/light';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { openThings, type LightAt } from '../../../../../src/engine/render/things/host.gpu';
import type { SurfaceHitEncodeStep } from '../../../../../src/engine/render/picture/screen.gpu';
import type { Lease } from '../../../../../src/engine/render/gpu/context.gpu';
import type { SolidItem } from '../../../../../src/engine/render/things/scene';
import { SECOND } from '../../../../../src/universe/time/clock';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';

afterEach(() => vi.unstubAllGlobals());

// source: crowds/visibility/cull.wgsl CrowdCell, the word of the flags; bit 0 says that the cell is ready
const CELL_WORDS = 16, FLAGS = 9;

// source: OURS, a pass that takes every call and does nothing
const pass = new Proxy({}, { get: () => () => undefined }) as GPURenderPassEncoder;
const encoder = { beginRenderPass: () => pass, beginComputePass: () => pass, clearBuffer() {}, copyBufferToBuffer() {} } as unknown as GPUCommandEncoder;

async function standing(until: () => Promise<void> = async () => {}) {
  const { device, write, buffers } = mockGpuDevice(), { scene: galaxy } = flightFrames(1);
  Object.assign(device.limits, { minUniformBufferOffsetAlignment: 256 });
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, QUERY_RESOLVE: 8, MAP_READ: 16, UNIFORM: 32, INDIRECT: 64, INDEX: 128, VERTEX: 256 });
  const system = '10/273/448/247/0>11/0/0/0/39', ground = childFrame(galaxy, { id: system + '/A1/ground', kind: 'body', unitPc: 1e-16 });
  const daylight = succeeded({ radiusM: 1e6, scaleM: 1e4, angles: 0, lamps: [], occluders: [] });
  const bindings = vi.spyOn(device, 'createBindGroup'), textures = vi.spyOn(device, 'createTexture');
  const host = await openThings({ device } as unknown as Lease, (async () => { await until(); return succeeded({ daylight: () => daylight }); }) as unknown as LightAt, async () => succeeded(''));
  const scene = new FlatScene(), view = new FlatView(), camera = defaultCamera(64, 48), frames = { scene: galaxy, known: [galaxy, ground] };
  const item: SolidItem = { key: 'herb', frame: ground.id, at: [0, 0, 1e6], radiusM: 1, words: new Uint32Array(4), placed: new Float32Array(32) };
  scene.solids.apply({ programs: [{ id: 'herb', source: 'herb' }], materials: [], forms: [[0, { program: 0, slot: 0, levels: [{ level: 0, errorM: 0, needs: [], corners: 3 }] }]], meshes: [],
    items: [item], gone: { meshes: [], items: [] }, view: { errorPx: 1, leastPx: 1 } });
  return { host, scene, view, camera, frames, galaxy, ground, write, bindings, buffers, textures };
}

it('lays the hits again when the frame of the things gets its row, and has the things in that laying', async () => {
  const { host, scene, view, camera, frames, galaxy, ground, write, bindings, buffers } = await standing();
  const laying = async (rows: readonly typeof ground[]) => {
    scene.spaces.length = 0;
    for (const frame of [galaxy, ...rows]) scene.space(frame);
    view.update(camera, frames, scene.spaces);
    const frame = { scene, camera, frames, force: false, material: () => 0, points: { view, light: new FrameLight(), covered() {} },
      reading: { faults: [], late: [], made: [], eye: { time: 0n } } } as unknown as FlatFrame;
    host.prepare(frame);
    await new Promise(done => setImmediate(done));
    write.mockClear();
    host.prepare(frame);
    const cells = write.mock.calls.find(([buffer]) => (buffer as { label: string }).label === 'Crowd cells')?.[2] as ArrayBufferView | undefined;
    return { faults: frame.reading!.faults, key: host.surfaceRevision, ready: cells && new Uint32Array(cells.buffer, cells.byteOffset, CELL_WORDS)[FLAGS]! & 1 };
  };
  await laying([ground]);
  const without = await laying([]), withRow = await laying([ground]), again = await laying([ground]);
  expect([without.faults, withRow.faults]).toEqual([[`Things. Supply a space for frame ${ground.id}; nothing in it is drawn`], []]);
  expect([without.ready, withRow.ready]).toEqual([0, 1]);
  expect(withRow.key).not.toBe(without.key);
  expect(again.key).toBe(withRow.key);
  const vertices = () => bindings.mock.calls.map(([desc]) => desc).filter(desc => desc.label === 'Things placed')
    .flatMap(desc => [...desc.entries].filter(entry => entry.binding === 6).map(entry => entry.resource)).at(-1);
  const before = vertices();
  const key = 'mesh';
  scene.solids.forms.push({ program: 0, slot: 0, levels: [{ level: 1, errorM: 1, needs: [key], mesh: key, corners: 3 }] });
  scene.solids.meshes.set(key, { key, words: new Uint32Array(1 << 20), index: new Uint32Array(3) });
  await laying([ground]);
  const last = buffers.mock.calls.map(([desc]) => desc.label).lastIndexOf('Chip mesh vertices');
  expect(vertices()).toHaveProperty('buffer', buffers.mock.results[last]!.value);
  expect(vertices()).not.toEqual(before);
});

it('is waited for, and so laid again, after a laying that lost the things', async () => {
  const { host, scene, view, camera, frames, galaxy, ground } = await standing();
  for (const frame of [galaxy, ground]) scene.space(frame);
  view.update(camera, frames, scene.spaces);
  let bound = true;
  const table = () => bound ? succeeded(undefined) : { ok: false, error: { kind: 'matter-bands', bound: 'a', requested: 'b' } };
  const frame = { scene, camera, frames, force: false, material: () => 0, matterFor: () => table, points: { view, light: new FrameLight(), covered() {} },
    reading: { faults: [], late: [], made: [], eye: { time: 0n } } } as unknown as FlatFrame;
  const lay = () => {
    const target = { width: camera.width, height: camera.height, strideFloats: 20, buffer: {} as GPUBuffer, hasPriorHits: false, markWritten() {} };
    const step = { target, encoder } as unknown as SurfaceHitEncodeStep;
    expect(host.prepareSurfaceHits!(frame, step)).toEqual(succeeded(undefined));
    return host.encodeSurfaceHits!(frame, step, true);
  };
  for (let i = 0; i < 4; i++) {
    host.prepare(frame);
    lay();
    await new Promise(done => setImmediate(done));
  }
  host.prepare(frame);
  expect(host.waiting).toBe(false);
  bound = false;
  expect(lay()).toEqual(succeeded([expect.stringContaining('matter')]));
  expect(host.waiting).toBe(true);
  for (let i = 0; i < 10; i++) lay();
  expect(host.waiting).toBe(false);
  bound = true;
  expect(lay()).toEqual(succeeded([]));
  bound = false;
  lay();
  expect(host.waiting).toBe(true);
  bound = true;
  expect(lay()).toEqual(succeeded([]));
  expect(host.waiting).toBe(false);
});

it('is whole while its daylight is renewed, and asks for the frame that brings the new one', async () => {
  let held = Promise.resolve(), come = () => {};
  const { host, scene, view, camera, frames, galaxy, ground } = await standing(() => held);
  for (const frame of [galaxy, ground]) scene.space(frame);
  view.update(camera, frames, scene.spaces);
  const show = async (seconds: bigint) => {
    const frame = { scene, camera, frames, force: false, material: () => 0, matterFor: () => () => succeeded(undefined), points: { view, light: new FrameLight(), covered() {} },
      reading: { faults: [], late: [], made: [], eye: { time: seconds * SECOND } } } as unknown as FlatFrame;
    host.prepare(frame);
    const step = { target: { width: camera.width, height: camera.height, strideFloats: 20, buffer: {} as GPUBuffer, hasPriorHits: false, markWritten() {} }, encoder } as unknown as SurfaceHitEncodeStep;
    expect(host.prepareSurfaceHits!(frame, step)).toEqual(succeeded(undefined));
    const laid = host.encodeSurfaceHits!(frame, step, true);
    await new Promise(done => setImmediate(done));
    return laid;
  };
  for (let i = 0; i < 4; i++) await show(0n);
  expect(host.waiting).toBe(false);
  held = new Promise(done => { come = done; });
  expect(await show(2n)).toEqual(succeeded([]));
  expect(host.waiting).toBe(true);
  come();
  await new Promise(done => setImmediate(done));
  expect(await show(2n)).toEqual(succeeded([]));
  expect(host.waiting).toBe(false);
});

it('opens the solid host without a buffer over 16 MiB or an unused shadow map', async () => {
  const { host, buffers, textures } = await standing();
  expect(buffers.mock.calls.filter(([desc]) => desc.size > 16 << 20)).toEqual([]);
  const sizes = textures.mock.calls.flatMap(([desc]) => desc.label === 'Things shade' ? [desc.size] : []);
  expect(sizes).toEqual([[1, 1, 3]]);
  const bytes = buffers.mock.calls.reduce((sum, [desc]) => sum + desc.size, 0);
  expect(host.bytes).toBe(bytes + 4 + 3 * 4);
  host.destroy();
});

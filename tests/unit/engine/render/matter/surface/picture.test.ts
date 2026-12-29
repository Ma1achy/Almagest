import { universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { afterEach, expect, it, vi } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { failed, succeeded } from '../../../../../../src/core/result';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { valueOf } from '../../../../names/value';
import { FlatHost } from '../../../../../../src/engine/render/debug-picture/pass.gpu';
import { RowsLook } from '../../../../../../src/engine/render/views/rows.gpu';
import { itemTable } from '../../../../../../src/engine/render/views/items.dev';
import { formOf } from '../../../../../../src/engine/render/views/view-forms.dev';
import { shapeViews } from '../../../../../../src/engine/render/views/debug/shape.dev';
import { surfaceChannels } from '../../../../../../src/engine/render/matter/surface/channels';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { makeFrame } from '../../../../../../src/engine/render/frame/world';
import { Lease } from '../../../../../../src/engine/render/gpu/lease.gpu';
import { PictureMatter } from '../../../../../../src/engine/render/matter/surface/binding.gpu';
import { surfaceCode } from '../../../../../../src/engine/render/matter/surface/shader';
import { plugs } from '../../../../../../src/session/plug/cards';
import type { Plug } from '../../../../../../src/session/plug/contract';
import { picturesOf } from '../../../../../../src/session/plug/pictures';
import { NONE } from '../../../../../../src/universe/common';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import type { Spot } from '../../../../../../src/universe/address/faces';
import { simulated } from '../../../../session/device';

afterEach(() => vi.unstubAllGlobals());

const address = '10/273/448/247/0>8/12/3/0/17>A1>ground 3/9/14/501';
const normal: [number, number, number] = [0,0,1];
const pointM: [number, number, number] = [1,2,3];
const cause = { edge: 0, own: .5, up: 1, age: .25 };
const given = { normal, roughness: .2, coveredM: .01, cause, pointM };
const bands = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 };
const noBand = () => failed({ kind: 'part-not-in-yet', what: 'band reading' });

async function open(withAnswers: boolean) {
  const sim = simulated(), { device } = sim;
  const sample = vi.fn((spot: Spot) => succeeded({ ...given, stuffId: spot.direction[0] < 0 ? 'granite' : 'worn steel' }));
  const incident = vi.fn(() => succeeded({ sun: normal, angularRadiusRad: .005, directNmgy: pointM, skyNmgy: normal, shadow: .5 }));
  let moved: (places: readonly string[]) => void;
  const stop = vi.fn(), asked = vi.fn(async () => succeeded({ surface: sample }));
  const fixture: Plug = { id: 'fixture', name: 'Test', ticket: 'test', gives: {
    picture: { open: async () => ({ of: asked, moved: hear => { moved = hear; return stop; } }) },
    light: { open: async () => ({ of: async () => succeeded({ gives: noBand, takes: noBand, sources: noBand, at: noBand, incident }) }) },
  } };
  const list = plugs.filter(p => ['surface', 'stuffs'].includes(p.id));
  if (withAnswers) list.push(fixture);
  const [part] = picturesOf(list, { seed: 42, how: NONE });
  const host = await part!.open(new Lease(device, 1, vi.fn()));
  const matter = new PictureMatter(device), scene = new FlatScene(), frames = flightFrames(1), camera = defaultCamera();
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address, time: 0n }, { budget: 1, errorPx: 1 }, scene, true);
  scene.space(frames.scene);
  for (const x of [0, -1, 1]) scene.triangle(0, [x,0,2], [x + .5,0,2], [x,.5,2], 0);
  reading.made!.push({ address: 'other', level: 'systems', ends: [3,0,0,0] }, { address, level: 'ground', ends: [9,0,0,0] });
  reading.choices.push(...reading.made!.map(item => ({ ...item, distanceM: 1, radiusPx: 20, errorPx: 1 })));
  const pass = sim.encoder.beginRenderPass() as unknown as GPURenderPassEncoder;
  let ready!: () => void;
  const woke = new Promise<void>(resolve => { ready = resolve; });
  const surface = { covered: vi.fn(), vertices: {} as GPUBuffer, bands, exposure: .5, wake: vi.fn(ready) };
  const frame = { reading, camera, frames, scene, force: false, surface, views: {} as GPUBuffer, pass, bindMatter: matter.forPass(pass) };
  return { ...sim, host, asked, frame, matter, prepare: () => host.prepare({ ...frame, material: matter.begin() }),
    moved: (address: string) => moved([address]), sample, incident, stop, woke };
}

it('keeps the parent and explains a missing picture answer', async () => {
  const { prepare, frame, pipeline } = await open(false);
  expect(prepare()).toBe(false);
  expect(frame.reading.faults).toContain('Surface picture not in yet');
  expect(pipeline).not.toHaveBeenCalled();
});

it('uses the selected triangles, exposure, table and shared depth again on a held pass', async () => {
  const { frame, host, matter, prepare, woke, asked, sample, pipeline, draw, write, moved, stop } = await open(true);
  expect(prepare()).toBe(false);
  expect(frame.surface.covered).not.toHaveBeenCalled();
  await woke;
  expect(asked).toHaveBeenCalledWith({ address, moment: 0n });
  expect(prepare()).toBe(true);
  expect(sample).toHaveBeenCalledWith(expect.objectContaining({ cellM: 1 / frame.reading.eye.focalPx }));
  expect(host.draw(frame)).toBe(true);
  expect(draw).toHaveBeenCalledWith(6, 1, 3, 3);
  expect(frame.surface.covered).toHaveBeenCalledWith([{ first: 3, count: 6 }]);
  expect(pipeline.mock.calls.map(([d]) => d.depthStencil?.depthCompare)).toEqual(['greater-equal', 'equal']);
  const sent = write.mock.calls.find(([b]) => b.label === 'Surface triangles')![2] as Float32Array;
  expect(sent[23]).toEqual(.5);
  expect(new Uint32Array(sent.buffer)[27]).toBe(1);
  const held = { setPipeline: vi.fn(), setBindGroup: vi.fn(), draw: vi.fn() } as unknown as GPURenderPassEncoder;
  expect(matter.readSurface!(held, {} as GPUBuffer, matter.forPass(held)).ok).toBe(true);
  expect(held.setBindGroup).toHaveBeenCalledTimes(2);
  expect(held.draw).toHaveBeenCalledWith(6, 1, 3, 3);
  expect(write.mock.calls.filter(([b]) => b.label === 'Picture matter')).toHaveLength(1);
  moved('elsewhere');
  expect(prepare()).toBe(true);
  expect(matter.readSurface).toBeUndefined();
  moved(address);
  expect(prepare()).toBe(false);
  expect(asked).toHaveBeenCalledTimes(2);
  host.destroy();
  expect(stop).toHaveBeenCalledOnce();
});

it('matches the packed surface stride and both pass bindings', () => {
  const shader = new WgslReflect(surfaceCode());
  expect(shader.structs.find(s => s.name === 'SurfaceTriangle')!.size).toBe(96);
  expect(shader.entry.fragment.map(f => f.name)).toEqual(expect.arrayContaining(['surfacePixel', 'readSurface']));
});

it('asks relative to the frame origin even when triangle offsets use a distant cell', async () => {
  const { prepare, frame, woke, sample } = await open(true);
  const { spaces } = frame.scene;
  spaces[0] = { frame: universeFrame(), cell: [1, 0, 0] };
  expect(prepare()).toBe(false);
  await woke;
  expect(prepare()).toBe(true);
  const direction = sample.mock.calls[0]![0].direction;
  expect(direction[0]).toBeGreaterThan(0);
  expect(direction[0] / direction[2]).toBeCloseTo((spaces[0]!.frame.cellSize - 5 / 6) / 2);
});

it('reports an unopened frame and a rejected surface query without drawing the wrong material', async () => {
  const { prepare, frame, host, woke, asked } = await open(true);
  const { surface: _pass, ...missing } = frame;
  expect(host.prepare(missing)).toBe(false);
  expect(frame.reading.faults).toContain('Surface shared exposure and surface pass not in yet');
  asked.mockRejectedValueOnce(Error('answer unavailable'));
  expect(prepare()).toBe(false);
  await woke;
  expect(prepare()).toBe(false);
  expect(frame.reading.faults.join(' ')).toContain('answer unavailable');
  expect(frame.surface.covered).not.toHaveBeenCalled();
});

it('does not shade a new date with a previous answer', async () => {
  const { prepare, frame, woke, asked } = await open(true);
  expect(prepare()).toBe(false);
  await woke;
  frame.reading.eye.time = 1n;
  expect(prepare()).toBe(false);
  expect(asked).toHaveBeenLastCalledWith({ address, moment: 1n });
});

it('replays every surface card alone and as an overlay on the same stone and metal rows', async () => {
  const { frame, host, matter, device, canvas, encoder, woke, sample, write, draw } = await open(true);
  Object.assign(device, { createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }) });
  const labels: string[] = [], begin = encoder.beginRenderPass;
  Object.assign(encoder, { beginRenderPass(d: GPURenderPassDescriptor) {
    labels.push(d.label!);
    return Object.assign(begin(), { setScissorRect: vi.fn() });
  } });
  const flat = valueOf(await FlatHost.create(device, canvas));
  const look = valueOf(await RowsLook.create(device, 'bgra8unorm', flat, vi.fn()));
  flat.look = look;
  flat.picture.add(host);
  flat.matter = matter;
  flat.prepare(frame);
  await woke;
  frame.surface.vertices = flat.rows.buffers[0]!;
  expect(flat.prepare(frame)).toBe(true);
  expect(sample).toHaveBeenCalledTimes(2);
  const ids = [...shapeViews.map(v => v.id), ...surfaceChannels, 'seams', 'surface-level'];
  for (const id of ids) {
    const owner = plugs.find(p => p.views?.some(v => v.id === id))!;
    const form = formOf(owner.id, owner.views!.find(v => v.id === id)!, () => true)!.look!;
    for (const strength of [1, .5]) {
      const items = itemTable(frame.reading, form.item ?? 'world', new Map(), 0);
      look.show([{ ...form, items, from: 0, to: 1, strength, heard: vi.fn() }]);
      labels.length = 0;
      draw.mockClear();
      flat.replay(frame.scene, {} as GPUTextureView, {} as GPUTextureView);
      expect(labels, id).toContain('Look paint');
      expect(labels.includes('Surface readings'), id).toBe(form.what === 'shape' || form.what === 'matter');
      const params = write.mock.calls.filter(([buffer]) => buffer.label === 'Look numbers').at(-1)![2] as Float32Array;
      expect(params[15], id).toBe(strength);
      if (form.channel) expect(params[4], id).toBe(form.channel[0]);
      expect(draw.mock.calls.filter(row => row[2] === 3), id).toHaveLength(form.what === 'matter' ? 2 : 1);
    }
  }
  expect(sample).toHaveBeenCalledTimes(2);
  expect(write.mock.calls.filter(([buffer]) => buffer.label === 'Picture matter')).toHaveLength(1);
  look.destroy();
  flat.destroy();
});

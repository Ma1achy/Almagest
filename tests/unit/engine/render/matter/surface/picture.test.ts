import { materialRow } from '../../../../../../src/core/physics/matter/types';
import { materialFrame } from '../../../../../../src/kinds/land/planet/land/page/material';
import { universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { afterEach, expect, it, vi } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { failed, succeeded } from '../../../../../../src/core/result';
import { SECOND } from '../../../../../../src/universe/time/clock';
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
import type { Answer, Spot } from '../../../../../../src/universe/address/faces';
import type { SurfaceHere } from '../../../../../../src/engine/render/matter/gives';
import { simulated } from '../../../../session/device';
import { finishShaders } from './shader-ready';

afterEach(() => vi.unstubAllGlobals());

const address = '10/273/448/247/0>8/12/3/0/17>A1>ground 3/9/14/501';
const normal: [number, number, number] = [0,0,1];
const pointM: [number, number, number] = [1,2,3];
const cause = { edge: 0, own: .5, up: 1, age: .25 };
const given = { normal, roughness: .2, coveredM: .01, cause, pointM };
const bands = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 };
const noBand = () => failed({ kind: 'part-not-in-yet', what: 'band reading' });

async function open(withAnswers: boolean, ground = false) {
  const sim = simulated(), { device } = sim;
  Object.assign(device, { createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }) });
  const sample = vi.fn((spot: Spot): Answer<SurfaceHere> => succeeded({ ...given, stuffId: spot.direction[0] < 0 ? 'granite' : 'worn steel' }));
  const incident = vi.fn(() => succeeded({ sun: normal, angularRadiusRad: .005, directNmgy: pointM, skyNmgy: normal, shadow: .5 }));
  let moved: (places: readonly string[]) => void;
  const palette = vi.fn(() => succeeded({ rows: [materialRow({})], age: .5 }));
  const daylight = vi.fn(() => succeeded({ radiusM: 1, scaleM: 0, angles: 0, occluders: [],
    lamps: [{ disc: { id: 'star', positionM: normal, radiusM: .01 }, fluxNmgy: pointM, air: new Float32Array() }] }));
  const stop = vi.fn(), asked = vi.fn(async () => succeeded({ surface: sample, ...ground && { palette } }));
  const fixture: Plug = { id: 'fixture', name: 'Test', ticket: 'test', gives: {
    picture: { open: async () => ({ of: asked, moved: hear => { moved = hear; return stop; } }) },
    light: { open: async () => ({ of: async () => succeeded({ gives: noBand, takes: noBand, sources: noBand, at: noBand, incident, daylight }) }) },
  } };
  const list: Plug[] = plugs.filter(p => p.picture?.host === 'surface' || p.id === 'stuffs').map(p => {
    const picture = p.picture;
    if (!picture) return p;
    return { ...p, gives: undefined, picture: { ...picture, open: (lease, take) => picture.open(lease, take) } };
  });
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
  return { ...sim, host, asked, frame, matter, palette, daylight, prepare: () => host.prepare({ ...frame, material: matter.begin() }),
    moved: (address: string) => moved([address]), sample, incident, stop, woke };
}

it('keeps the parent and explains a missing picture answer', async () => {
  const { prepare, frame, pipeline } = await open(false);
  expect(prepare()).toBe(false);
  expect(frame.reading.faults).toContain('Surface picture not in yet');
  expect(pipeline).not.toHaveBeenCalled();
});

it('leaves a lit parent visible when a finer recipe is missing, even if the child came first', async () => {
  const { prepare, host, frame, sample, woke, draw } = await open(true);
  const { reading, surface } = frame;
  const above = { face: 3, level: 8, i: 7, j: 250 };
  const page = { tile: { face: 3, level: 9, i: 14, j: 501 }, above, names: [], pointsM: [], radiusM: 1, shares: new Float32Array() };
  const child = reading.made![1]!;
  child.ends[0] = 6;
  child.page = page;
  reading.made!.push({ level: 'ground', address: address.replace('9/14/501', '8/7/250'), ends: [9,0,0,0], page: { ...page, tile: above, above: undefined } });
  reading.choices.push(reading.choices[1]!);
  expect(prepare()).toBe(false);
  await woke;
  reading.faults.push('Other host');
  const original = sample.getMockImplementation()!;
  sample.mockImplementation(spot => spot.direction[0] < 0
    ? failed({ kind: 'part-not-in-yet', what: 'fine recipe' }) : original(spot));
  expect(surface.covered).not.toHaveBeenCalled();
  await finishShaders(host, wake => surface.wake.mockImplementation(wake), () => {
    expect(prepare()).toBe(true);
    expect(host.draw(frame)).toBe(true);
  });
  expect(draw).toHaveBeenCalledWith(3, 1, 6, 6);
  expect(surface.covered).toHaveBeenCalledWith([{ first: 3, count: 3 }, { first: 6, count: 3 }]);
  expect(reading.faults).toContain('Surface ' + address + ' fine recipe not in yet');
  sample.mockImplementation(original);
  expect(prepare()).toBe(true);
  expect(reading.faults).toEqual(['Other host']);
  expect(host.drawnRows).toBe(2);
  host.destroy();
});

it('uses the selected triangles, exposure, table and shared depth again on a held pass', async () => {
  const { frame, host, matter, device, prepare, woke, asked, sample, pipeline, draw, write, moved, stop } = await open(true);
  expect(prepare()).toBe(false);
  expect(frame.surface.covered).not.toHaveBeenCalled();
  await woke;
  expect(asked).toHaveBeenCalledWith({ address, moment: 0n });
  const wakeWith = (wake: () => void) => frame.surface.wake.mockImplementation(wake);
  const render = () => {
    expect(prepare()).toBe(true);
    expect(host.draw(frame)).toBe(true);
  };
  await finishShaders(host, wakeWith, render);
  expect(sample).toHaveBeenCalledWith(expect.objectContaining({ cellM: 1 / frame.reading.eye.focalPx }));
  expect(draw).toHaveBeenCalledWith(6, 1, 3, 3);
  expect(frame.surface.covered).toHaveBeenCalledWith([{ first: 3, count: 6 }]);
  const modules = (device.createShaderModule as ReturnType<typeof vi.fn>).mock.calls.map(([d]) => d as { label?: string; code: string });
  const near = modules.find(m => m.label?.startsWith('Surface near'));
  expect(near?.code).toContain('fn mat_crystal');
  expect(near?.code).toContain('fn mat_metal');
  expect(near?.code).not.toContain('fn mat_leaf');
  expect(near?.code).not.toContain('fn mat_sawn');
  const sent = write.mock.calls.find(([b]) => b.label === 'Surface triangles')![2] as Float32Array;
  expect(sent[23]).toEqual(.5);
  expect(new Uint32Array(sent.buffer)[27]).toBe(1);
  const held = { setPipeline: vi.fn(), setBindGroup: vi.fn(), draw: vi.fn() } as unknown as GPURenderPassEncoder;
  await finishShaders(host, wakeWith, () => {
    render();
    expect(matter.readSurface!(held, {} as GPUBuffer, matter.forPass(held)).ok).toBe(true);
  });
  expect(pipeline.mock.calls.map(([d]) => [d.label, d.depthStencil?.depthCompare])).toEqual([
    ['Surface near triangles:crystal,metal', 'greater-equal'], ['Surface read triangles', 'equal'],
  ]);
  expect(sample).toHaveBeenCalledTimes(2);
  expect(held.setBindGroup).toHaveBeenCalledTimes(3);
  expect(held.draw).toHaveBeenCalledWith(6, 1, 3, 3);
  expect(write.mock.calls.filter(([b]) => b.label === 'Picture matter')).toHaveLength(1);
  moved('elsewhere');
  expect(prepare()).toBe(true);
  expect(matter.readSurface).toBeUndefined();
  moved(address);
  expect(prepare(), 'the ground stands until its new answer is there').toBe(true);
  expect(asked).toHaveBeenCalledTimes(2);
  host.destroy();
  expect(stop).toHaveBeenCalledOnce();
});

it('matches the packed surface stride and both pass bindings', () => {
  const shader = new WgslReflect(surfaceCode(materialFrame()));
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

it('shades a new date with the answer before it until its own is there, and asks for no moment that looks the same', async () => {
  const { prepare, frame, woke, asked } = await open(true);
  expect(prepare()).toBe(false);
  await woke;
  frame.reading.eye.time = 1n;
  expect(prepare()).toBe(true);
  expect(asked).toHaveBeenCalledTimes(1);
  frame.reading.eye.time = 2n * SECOND;
  expect(prepare()).toBe(true);
  expect(asked).toHaveBeenLastCalledWith({ address, moment: 2n * SECOND });
});

it('replays every surface card alone and as an overlay on the same stone and metal rows', async () => {
  const { frame, host, matter, device, canvas, encoder, woke, sample, write, draw } = await open(true);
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
      await finishShaders(host, wake => frame.surface.wake.mockImplementation(wake), () => {
        expect(flat.prepare(frame)).toBe(true);
        labels.length = 0;
        draw.mockClear();
        flat.replay(frame.scene, {} as GPUTextureView, {} as GPUTextureView);
      });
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

it('supplies uploaded corners, wakes a still frame, and replays only uncovered flat patches unless requested', async () => {
  const { frame, device, canvas, host, matter, sample, draw, write } = await open(true);
  const { surface: _manual, ...automatic } = frame;
  const flat = valueOf(await FlatHost.create(device, canvas));
  flat.picture.add(host);
  flat.matter = matter;
  const awake = new Promise<void>(resolve => { flat.onPicture = resolve; });
  expect(flat.prepare(automatic)).toBe(true);
  flat.draw(automatic);
  expect(draw).toHaveBeenCalledWith(9);
  await awake;
  await finishShaders(host, wake => { flat.onPicture = wake; }, () => {
    expect(flat.prepare(automatic)).toBe(true);
    draw.mockClear();
    flat.draw(automatic);
  });
  expect(draw.mock.calls).toEqual([[6, 1, 3, 3], [3]]);
  const triangles = write.mock.calls.find(([b]) => b.label === 'Surface triangles')![2] as Float32Array;
  expect(triangles[23]).toBeCloseTo(Math.PI / 3);
  expect(flat.prepare(automatic)).toBe(false);
  automatic.reading.selectionId = 1;
  const returned = { ...automatic, reading: { ...automatic.reading } };
  expect(flat.prepare(returned)).toBe(false);
  const replay = () => flat.replay(frame.scene, {} as GPUTextureView, {} as GPUTextureView);
  expect(replay()).toEqual([{ name: 'surface', rows: 2 }, { name: 'Patches', rows: 3 }]);
  expect(sample).toHaveBeenCalledTimes(2);
  flat.layers = ['patches'];
  expect(flat.prepare(automatic)).toBe(true);
  expect(replay().at(-1)).toEqual({ name: 'Patches', rows: 9 });
  expect(sample).toHaveBeenCalledTimes(2);
  expect(write.mock.calls.filter(([b]) => b.label === 'Surface triangles')).toHaveLength(1);
  flat.destroy();
});

it('retains the air path and each additional stellar disc for the physical and held passes', async () => {
  const { frame, prepare, woke, incident, write, host } = await open(true);
  const primary = valueOf(incident());
  const beam = { ...primary, sun: pointM, directNmgy: normal, shadow: .125 };
  const path = { transmission: [.75,.5,.25] as typeof normal, scatteredNmgySr: pointM };
  const sky = succeeded({ ...primary, path, others: [beam] });
  incident.mockReturnValue(sky);
  expect(prepare()).toBe(false);
  await woke;
  await finishShaders(host, wake => frame.surface.wake.mockImplementation(wake), () => {
    expect(prepare()).toBe(true);
    expect(host.draw(frame)).toBe(true);
  });
  const records = write.mock.calls.find(([b]) => b.label === 'Surface paths')![2] as Float32Array;
  const words = new Uint32Array(records.buffer);
  expect([words[3], words[7], words[11], words[15]]).toEqual([2, 3, 3, 4]);
  expect([...records.slice(0, 3)]).toEqual(path.transmission);
  expect([...records.slice(4, 7)]).toEqual(path.scatteredNmgySr);
  expect([...records.slice(16, 19)]).toEqual(beam.sun);
  expect(records[23]).toBe(beam.shadow);
  host.destroy();
});

it('does one body of work for a moving eye over 92000 triangles and never visits a triangle on the page', async () => {
  const { frame, host, prepare, sample, incident, palette, daylight, write, woke, draw } = await open(true, true);
  const pages = 2875, vertices = 96;
  frame.scene.soil.reserve(pages);
  frame.scene.soil.count = pages;
  frame.scene.patches.count = pages * vertices;
  frame.reading.soil = { other: false, batches: [{
    address: address.split('>ground')[0]!, frame: 0, names: ['granite'], firstPage: 0, pages, vertices, ranges: [{ first: 0, count: pages * vertices }],
  }] };
  expect(prepare()).toBe(false);
  await woke;
  await finishShaders(host, wake => frame.surface.wake.mockImplementation(wake), () => {
    draw.mockClear();
    expect(prepare()).toBe(true);
    expect(host.draw(frame)).toBe(true);
  });
  expect(host.drawnRows).toBe(92000);
  expect(draw.mock.calls).toEqual([[vertices, pages, 0, 0x80000000]]);
  write.mockClear();
  palette.mockClear();
  daylight.mockClear();
  frame.camera.panGal[0] += 1;
  expect(prepare()).toBe(true);
  expect(host.draw(frame)).toBe(true);
  expect(palette).toHaveBeenCalledTimes(1);
  expect(daylight).toHaveBeenCalledTimes(1);
  expect(sample).not.toHaveBeenCalled();
  expect(incident).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  host.destroy();
});

it('draws the ground by its plainest law when the device refuses its far program, and tells of the refusal', async () => {
  const { frame, host, prepare, pipeline, woke } = await open(true, true);
  const { FACETS, FACET_WORDS, HEADER } = await import('../../../../../../src/engine/render/matter/surface/soil');
  Object.assign(frame.surface, { hits: true });
  const { scene, reading } = frame, made = pipeline.getMockImplementation()!;
  pipeline.mockImplementation(d => d.label === 'Ground far soil' ? Promise.reject(Error('unresolved call target')) : made(d));
  const slot = scene.soil.next();
  scene.soil.floats[slot + HEADER + FACETS * FACET_WORDS] = 1;
  reading.soil = { other: false, batches: [{ address: address.split('>ground')[0]!, frame: 0, names: ['granite'],
    firstPage: 0, pages: 1, vertices: 96, ranges: [{ first: 0, count: 96 }] }] };
  expect(prepare()).toBe(false);
  await woke;
  await finishShaders(host, wake => frame.surface.wake.mockImplementation(wake), () => { prepare(); });
  expect(pipeline.mock.calls.map(([d]) => d.label)).toContain('Ground plain soil');
  expect(reading.faults.join(' ')).toContain('Ground far soil');
  host.destroy();
});

it('draws far hits while compiling only the visible page family, then resolves geometry once', async () => {
  const { frame, host, prepare, matter, pipeline, woke, encoder, draw, device, palette } = await open(true, true);
  Object.assign(device.limits, { minUniformBufferOffsetAlignment: 256 });
  const { FACETS, FACET_WORDS, HEADER } = await import('../../../../../../src/engine/render/matter/surface/soil');
  Object.assign(frame.surface, { hits: true });
  const { scene, reading, camera } = frame;
  Object.assign(camera, { width: 128, height: 128 });
  const slot = scene.soil.next();
  scene.soil.floats[slot + HEADER + FACETS * FACET_WORDS] = 1;
  reading.soil = { other: false, batches: [{ address: address.split('>ground')[0]!, frame: 0, names: ['granite'],
    firstPage: 0, pages: 1, vertices: 96, ranges: [{ first: 0, count: 96 }] }] };
  expect(prepare()).toBe(false);
  await woke;
  Object.assign(encoder.beginRenderPass(), { setScissorRect: vi.fn() });
  Object.assign(encoder, { clearBuffer: vi.fn(), beginComputePass: () => ({
    setPipeline: vi.fn(), setBindGroup: vi.fn(), dispatchWorkgroups: vi.fn(), end: vi.fn(),
  }) });
  const target = { width: camera.width, height: camera.height, buffer: {} as GPUBuffer, strideFloats: 20 as const, markWritten: vi.fn() };
  const strips = Math.ceil(target.height / Math.floor(65_536 / target.width));
  const passes = () => (encoder.beginRenderPass.mock.calls as unknown as [GPURenderPassDescriptor][]).map(([pass]) => pass.label);
  const twice = ['Ground geometry', 'Solid hits'].flatMap(label => Array<string>(strips).fill(label));
  const encode = () => host.encodeSurfaceHits!({ ...frame, matterFor: pass => matter.forPass(pass) },
    { target, encoder: encoder as unknown as GPUCommandEncoder });
  const coarseReady = new Promise<void>(wake => frame.surface.wake.mockImplementation(wake));
  expect(prepare()).toBe(true);
  expect(pipeline.mock.calls.map(([d]) => d.label)).toEqual(['Ground far soil']);
  await coarseReady;
  const flatReady = new Promise<void>(wake => frame.surface.wake.mockImplementation(wake));
  expect(prepare()).toBe(true);
  expect(pipeline.mock.calls.map(([d]) => d.label), 'coarse ground waits for no material').toEqual(['Ground far soil', 'Ground flat']);
  await flatReady;
  expect(prepare()).toBe(true);
  expect(host.waiting, 'a program on its way is work, no fault').toBe(true);
  expect(reading.faults.join(' ')).not.toContain('compiling');
  encoder.beginRenderPass.mockClear();
  const first = encode();
  expect(first.ok && first.value, 'what the ground still lacks, by name').toEqual([expect.stringMatching(/^the light of the sky/), expect.stringMatching(/^program Ground/)]);
  expect(passes()).toEqual(twice);
  expect(draw).toHaveBeenCalledWith(96, 1, 0, 0x80000000);
  expect(target.markWritten).toHaveBeenCalledOnce();
  await finishShaders(host, wake => frame.surface.wake.mockImplementation(wake), () => {
    expect(prepare()).toBe(true);
    encoder.beginRenderPass.mockClear();
    target.markWritten.mockClear();
    expect(encode().ok).toBe(true);
  });
  expect(reading.faults).toEqual([]);
  expect(passes()).toEqual(twice);
  expect(target.markWritten).toHaveBeenCalledOnce();
  expect(pipeline.mock.calls.map(([d]) => d.label)).toEqual(['Ground far soil', 'Ground flat', 'Ground relief plain', 'Ground soil shading plain']);

  palette.mockImplementation(() => succeeded({ rows: [materialRow({}), materialRow({ family: 1 })], age: .5 }));
  scene.soil.floats[slot + HEADER + FACETS * FACET_WORDS + 1] = .5;
  reading.soil!.batches[0]!.names = ['granite', 'ice'];
  const drawnBy: number[] = [], passed = encoder.beginRenderPass() as unknown as { setPipeline: () => void };
  const painted = vi.spyOn(passed, 'setPipeline').mockImplementation(() => { drawnBy[drawnBy.length - 1]!++; });
  const begun = encoder.beginRenderPass.getMockImplementation()!;
  encoder.beginRenderPass.mockImplementation(() => { drawnBy.push(0); return begun(); });
  await finishShaders(host, wake => frame.surface.wake.mockImplementation(wake), () => {
    expect(prepare()).toBe(true);
    drawnBy.length = 0;
    expect(encode().ok).toBe(true);
  });
  expect(reading.faults).toEqual([]);
  expect(drawnBy, 'two programs of relief and two of light, each alone in its pass').toEqual(Array(4 * strips).fill(1));
  painted.mockRestore();
  host.destroy();
});

import { AIR_FLOATS, MIST_BODY, MOST_MIST, WATER_AT } from '../../src/engine/body/air';
import { LOOK } from '../../src/kinds/ring/table';
import { makeSystem } from '../../src/universe/systems/make';
import { NovaShellLayer } from '../../src/kinds/star/nova-shell';
import { SunLayer } from '../../src/kinds/star/sun';
import * as jet from '../../src/kinds/young-disc/jet';
import type { BirthTables } from '../../src/kinds/young-disc/made';
import { VtPn } from '../../src/kinds/nebula/pn-gpu';
import { PN_FLOATS } from '../../src/makers/galaxy/physics/planetary/population';
import type { VtTiles } from '../../src/engine/volume/tiles';
import { readFileSync } from 'node:fs';
import { afterEach, it, expect, vi } from 'vitest';
import { AuroraLayer } from '../../src/engine/body/aurora';
import { Kept, RequiredTable } from '../../src/engine/body/kept';
import { BodyPass, bodyTraceCode } from '../../src/engine/body/pass';
import { BodyTraces } from '../../src/engine/body/traces';
import { birthScene, fedHole } from '../../src/engine/body/scene';
import { Jobs } from '../../src/engine/jobs';
import type { CrewCall, CrewStep } from '../../src/engine/crew';
import { stopWork, supplyWorkers } from '../../src/engine/work';
import { HoleLayer } from '../../src/kinds/black-hole/layer';
import { useCore } from '../../src/kinds/black-hole/index';
import { livingScene } from '../../src/kinds/planet/living/example';
import { RingBook } from '../../src/kinds/ring/book';
import { RingLayer, RingsRows, ringPart } from '../../src/kinds/ring/ring';
import { CoronaLayer } from '../../src/kinds/star/corona';
import { SmallLayer } from '../../src/engine/body/small';
import { neutronPart } from '../../src/kinds/star/neutron';
import { FeedingLayer, feedingPart } from '../../src/kinds/star/feeding';
import { BirthLayer } from '../../src/kinds/young-disc/layer';
import { pairSystem } from '../../src/universe/systems/feeding';
import { placed, systemFrame } from '../../src/engine/body/system';
import { sceneFrame } from '../../src/universe/scene-frames';
import { BANDS, device, later, stage } from './engine/stage';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const room = { fresh: false, first: 0, put() {}, few() {} };

it('coalesces changing sun heights, releases a refusal and tries a changed ring', async () => {
  const s = stage(20), ready = vi.fn(), ring = new RingLayer(device().dev, ready);
  const world = s.scene.spheres[2]!;
  world.ring = { seed: 3, inner: 4e6, outer: 7e6, depth: 1, kelvin: 80, ice: .5 };
  let refuse!: (e: Error) => void;
  const make = vi.spyOn(RingBook, 'make').mockImplementation(() => new Promise((_, reject) => { refuse = reject; }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const write = () => ring.write(s.frame, BANDS, s.scene, undefined, undefined, room);
  write(); expect(ring.holding).toBe(true);
  s.frame.order[s.frame.sourceRow[0]!]!.temperatureK += 10;
  write(); expect(make).toHaveBeenCalledTimes(1);
  refuse(new Error('cannot lay out')); await later(); expect(ready).toHaveBeenCalledTimes(1);
  write(); expect(make).toHaveBeenCalledTimes(2);
  refuse(new Error('cannot lay out')); await later();
  write(); expect(ring.holding).toBe(false); expect(make).toHaveBeenCalledTimes(2);
  world.ring.ice = .6; write(); expect(ring.holding).toBe(true); expect(make).toHaveBeenCalledTimes(3);
  ring.destroy(); refuse(new Error('gone')); await later(); expect(ready).toHaveBeenCalledTimes(2);
});

it('prepares the ground tiles alongside the full trace without holding a ready picture', async () => {
  const { dev } = device(), t = new BodyTraces(dev, () => '', () => {});
  const parts = ['close', 'star'].map(id => ({ id, at: {}, module: '' }));
  t.ask('a', parts);
  await t.whole();
  expect(t.sets.has('close')).toBe(true);
  expect(t.sets.size).toBe(2);
  expect(t.holding).toBe(false);
});

it('holds a complete ring trace if the combined planet and ring trace fails', async () => {
  const { dev } = device(), t = new BodyTraces(dev, () => '', () => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(dev, 'createComputePipelineAsync').mockRejectedValueOnce(new Error('too large'));
  const parts = ['rings', 'ringforms', 'living', 'gas'].map(id => ({ id, at: {}, module: '' }));
  t.ask('a', parts); await t.whole();
  t.ask('a', parts); expect(t.holding).toBe(true); await t.whole();
  expect(t.sets.has('rings+ringforms')).toBe(true);
});

it('checks the bindings of a finished body trace even when the first choice is still compiling', async () => {
  const { dev, made } = device();
  const { settings } = await vi.importActual<{ settings: { 'worlds with ring': (tools: object) => Promise<void> } }>(
    '../../tools/moves/settings.mjs');
  await settings['worlds with ring']({ device: () => dev, load: async () => ({ BodyPass }) });
  expect(made).toContain('body trace, rings');
});

it('keeps ring forms when the living planet was left out after a device loss', async () => {
  const { dev, made } = device(), pass = new BodyPass(dev);
  pass.without = id => id === 'living';
  await pass.prepare(livingScene('giant')); await pass.whole();
  expect(made).toContain('body trace, rings+ringforms');
  expect(made.filter(s => s.startsWith('body trace,')).every(s => !s.includes('gas'))).toBe(true);
});

it('only wakes once for the first water table, and releases a refused table until inputs change', async () => {
  const fault = vi.fn(), ready = vi.fn();
  const water = new RequiredTable(new Kept<number>(), fault);
  const failed = vi.fn(function* () { throw new Error('bad water'); });
  water.ask('ice', failed, ready);
  expect(water.ask('ice', failed, ready).holding).toBe(true);
  await later();
  expect(ready).toHaveBeenCalledTimes(1); expect(fault).toHaveBeenCalledTimes(1);
  expect(water.ask('ice', failed, ready).holding).toBe(false);
  expect(failed).toHaveBeenCalledTimes(1);
  const made = function* () { return 2; };
  expect(water.ask('sea', made, ready).holding).toBe(true);
  await later(); expect(water.ask('sea', made, ready).value).toBe(2);
});

it('reports a broken hole core once and retries after the disc changes, without a clock', async () => {
  const { dev } = device(), layer = new HoleLayer(dev, () => {});
  const bin = readFileSync(new URL('../../src/kinds/black-hole/hole-disc.wasm', import.meta.url));
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const s = stage(20), scene = fedHole();
  const write = () => layer.write({ ...s.frame, order: scene.spheres }, BANDS, scene);
  try {
    useCore(new ArrayBuffer(4));
    write(); expect(layer.holding).toBe(true);
    await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1));
    write(); expect(layer.holding).toBe(false); await later();
    expect(error).toHaveBeenCalledTimes(1);
    scene.spheres = fedHole(1e8).spheres;
    write(); expect(layer.holding).toBe(true);
    await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(2));
  } finally { layer.destroy(); useCore(Uint8Array.from(bin).buffer); }
});

it('releases a failed young disc shader and retries in another system', async () => {
  const { dev } = device(), s = stage(4), disc = new BirthLayer(dev, () => {});
  const scene = birthScene('boiled'), frame = { ...s.frame, order: scene.spheres };
  const make = vi.spyOn(dev, 'createComputePipelineAsync').mockRejectedValueOnce(new Error('bad shader'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const draw = () => disc.write(frame, BANDS, scene, undefined, undefined, room);
  draw(); expect(disc.holding).toBe(true); await later(); draw();
  expect(disc.holding).toBe(false); expect(make).toHaveBeenCalledTimes(1);
  scene.frame = { ...scene.frame, id: 'another' }; draw();
  expect(disc.holding).toBe(true); expect(make).toHaveBeenCalledTimes(2);
});

it('chooses the thread trace from this frame’s occultation', () => {
  const { dev } = device(), pass = new BodyPass(dev), s = stage(4);
  Object.assign(dev, { createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }) });
  delete s.scene.spheres[2]!.land;
  s.scene.spheres[0]!.star = { seed: 1, gravity: 274, day: 86400, axes: [1,0,0,0,1,0,0,0,1] };
  pass.scene = s.scene;
  pass.without = id => id !== 'corona';
  const wanted = vi.spyOn(CoronaLayer, 'wanted').mockReturnValue(false);
  vi.spyOn(CoronaLayer, 'hidden').mockReturnValueOnce(true).mockReturnValueOnce(false);
  pass.write(s.camera, s.frames, 1, 1, BANDS);
  pass.write(s.camera, s.frames, 1, 1, BANDS);
  expect(wanted.mock.calls.map(call => call[2])).toEqual([true, false]);
  pass.destroy();
});

it('wakes a refused thread pipeline, then allows a different star system to request it', async () => {
  const { dev } = device(), s = stage(4), ready = vi.fn(), threads = new CoronaLayer(dev, ready);
  const make = vi.spyOn(dev, 'createRenderPipelineAsync').mockRejectedValueOnce(new Error('bad binding'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const draw = () => threads.write(s.frame, BANDS, s.scene, undefined, undefined, room);
  draw(); await later(); expect(ready).toHaveBeenCalledTimes(1);
  draw(); expect(make).toHaveBeenCalledTimes(1);
  s.scene.frame = { ...s.scene.frame, id: 'next' }; draw();
  expect(make).toHaveBeenCalledTimes(2);
});

it('distinguishes missing aurora and feeding maps from a submitted layer', () => {
  const s = stage(4), jobs = new Jobs({ size: 1, stop() {}, run: () => new Promise(() => {}) });
  const sky = new AuroraLayer(() => {}); sky.jobs = () => jobs;
  s.scene.spheres[2]!.aurora = { globe: 'earth' };
  sky.write(s.frame, BANDS, s.scene, s);
  expect(sky.holding).toBe(true); expect(sky.count).toBe(0);
  const pair = pairSystem({ seed: 1, mass: 1, age: 5, metals: 0, compact: 'dwarf-nova' });
  const scene = placed(pair, systemFrame(pair, sceneFrame(1), [0, 0, 0]), 0n, null);
  const feeding = new FeedingLayer(() => {}); feeding.jobs = () => jobs;
  feeding.write({ ...s.frame, order: scene.spheres, eyeKm: scene.spheres.map(() => [0, 0, -1000]) }, BANDS, scene, undefined, undefined, room);
  expect(feeding.holding).toBe(true); expect(feeding.count).toBe(0);
});

it('returns failed nebula map slots and restarts the worker only for a changed request', () => {
  const g = device(), table = {} as GPUBuffer;
  const posted: number[] = [], workers: Stand[] = [];
  class Stand {
    onerror!: (e: Event) => void;
    constructor() { workers.push(this); }
    postMessage(m: { id: number }) { posted.push(m.id); }
    terminate() {}
  }
  vi.stubGlobal('Worker', Stand);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const maps = new VtPn(g.dev, {} as VtTiles);
  const data = new Float32Array(5 * PN_FLOATS), ids = new Uint32Array([1, 2, 3, 4, 5]);
  ids.forEach((_, i) => data.set([0, 0, 10, 1], i * PN_FLOATS));
  maps.setScene([{ data, ids, bulge: new Uint8Array(ids.length), unit: [1, 1, 1], count: ids.length, pc: 1 }], 1);
  Object.assign(maps, { choice: [{ singles: [0, 1, 2, 3, 4] }] });
  const update = () => maps.maps(table, [[0, 0, 0]], .01);
  update(); expect(maps.pending).toBe(4); expect(maps.omitted).toBe(1);
  data[4 * PN_FLOATS + 3] = 1.01; update();
  expect(posted).toEqual([1, 2, 3, 4]);
  workers[0]!.onerror(new Event('error'));
  update(); expect(workers).toHaveLength(1); expect(maps.pending).toBe(0);
  data[4 * PN_FLOATS + 3] = 1.2; update();
  expect(workers).toHaveLength(2); expect(posted.slice(4)).toContain(5);
  maps.destroy();
});

it('keeps both sun tables and their indices when reflected moonlight moves to the front', () => {
  const { dev, wrote } = device(), layer = new RingLayer(dev), s = stage(20);
  const f = s.frame, world = s.scene.spheres[2]!, row = f.order.indexOf(world);
  world.ring = { seed: 3, inner: 4e6, outer: 7e6, depth: 1, kelvin: 80, ice: .5 };
  const stars = f.sourceRow.filter(r => f.order[r]!.albedo === undefined);
  const make = vi.spyOn(RingBook, 'make').mockImplementation(() => new Promise(() => {}));
  const write = (order: number[]) => {
    f.sourceRow = order;
    layer.write(f, BANDS, s.scene, undefined, undefined, room);
    expect(layer.picture).toBe(wrote.get('rings'));
    const header = new Uint32Array(wrote.get('rings')!.buffer);
    return header[RingsRows.float('head', 'firstSun')];
  };
  expect(write([row, ...stars])).toBe(1);
  const under = make.mock.calls[0]![2];
  expect(under.sines).toHaveLength(2);
  expect(under.sines.every(Number.isFinite)).toBe(true);
  expect(under.kelvin).toBe(f.order[stars[0]!]!.temperatureK);
  expect(write([...stars, row])).toBe(0);
  expect(make).toHaveBeenCalledTimes(1);
  expect(ringPart.module).toContain('s + rings.firstSun');
  expect(ringPart.module).toContain('(b.sin_a - off) * (b.sin_a + off)');
  layer.destroy();
});

it('names even a thin ring in a placed scene and drops it at zero depth', () => {
  const system = makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 });
  const b = system.bodies.find(b => b.ring)!;
  const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]);
  const show = (depth: number) => {
    b.ring = { ...b.ring!, depth };
    return placed(system, frame, 0n, null, 32).spheres.find(s => s.id === b.id)!.ring;
  };
  expect(show(1e-7)?.depth).toBe(1e-7);
  expect(show(0)).toBeUndefined();
});

it('holds the sun surface until its jobs arrive', () => {
  const s = stage(4), layer = new SunLayer(() => {});
  const jobs = new Jobs({ size: 1, stop() {}, run: () => new Promise(() => {}) });
  layer.jobs = () => jobs;
  const star = s.scene.spheres[0]!;
  star.temperatureK = 5772;
  star.star = { seed: 1, gravity: 274, day: 86400, axes: [1,0,0,0,1,0,0,0,1] };
  layer.write(s.frame, BANDS, s.scene, undefined, undefined, room);
  expect(layer.holding).toBe(true); expect(layer.count).toBe(0);
  layer.destroy();
});

it('wakes a waiting nova shell on refusal and asks again in another system', async () => {
  const { dev } = device(), s = stage(4), ready = vi.fn(), layer = new NovaShellLayer(dev, ready);
  const make = vi.spyOn(dev, 'createRenderPipelineAsync').mockRejectedValueOnce(new Error('bad binding'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const write = () => layer.write(s.frame, BANDS, s.scene);
  write(); expect(layer.holding).toBe(true);
  await later(); write();
  expect(ready).toHaveBeenCalledTimes(1); expect(layer.holding).toBe(false);
  expect(layer.count).toBe(0); expect(make).toHaveBeenCalledTimes(1);
  s.scene.frame = { ...s.scene.frame, id: 'next' }; write();
  expect(make).toHaveBeenCalledTimes(2);
  await later(); expect(layer.holding).toBe(false); layer.destroy();
});

it('holds a jet until its answer and retries a refused jet on a changed request', async () => {
  const s = stage(4), scene = birthScene('main');
  const load = vi.spyOn(jet, 'loadJet').mockRejectedValue(new Error('missing flow'));
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const layer = new BirthLayer(device().dev, () => {}, birth => ({ birth, ask() {}, done: true, destroy() {} }) as unknown as BirthTables);
  const write = () => layer.write({ ...s.frame, order: scene.spheres }, BANDS, scene, undefined, undefined, room);
  write(); await later(); write();
  expect(error.mock.calls[0]![1]).toMatchObject({ message: 'missing flow' });
  expect(load).toHaveBeenCalledTimes(1); expect(layer.holding).toBe(false);
  scene.frame = { ...scene.frame, id: 'next' }; write();
  expect(load).toHaveBeenCalledTimes(2); expect(layer.holding).toBe(true);
  await later(); expect(layer.holding).toBe(false); layer.destroy();
});

it('keeps the first site cloud in the frame decision and ignores superseded answers', async () => {
  const s = stage(4), ready = vi.fn(), pass = new BodyPass(device().dev, ready);
  const asked: { id: number; answer: (data: object) => Promise<void> }[] = [];
  stopWork();
  vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
  vi.stubGlobal('Worker', class {});
  supplyWorkers(() => {
    const hand = { onmessage(_: unknown) {}, terminate() {}, postMessage(call: CrewCall | CrewStep) {
      const { id } = call;
      if ('job' in call && call.job === 'grid') asked.push({ id, answer: async data => { hand.onmessage({ data: { id, ...data } }); await new Promise(done => setImmediate(done)); } });
    } };
    return hand as unknown as Worker;
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const world = s.scene.spheres[2]!;
  world.land!.made = { site: 'water-falls', radiusM: world.radiusM, gravity: 9.8 };
  pass.scene = s.scene;
  pass.cloud.scene(s.scene);
  expect(pass.holding).toBe(true);
  s.scene.frame = { ...s.scene.frame, id: 'second' };
  // Under another sun: the same grid would be one job for both.
  const star = s.scene.spheres.find(b => b.albedo === undefined && b.temperatureK > 0)!, [east, north, up] = star.position;
  star.position = [north, up, east];
  pass.cloud.scene(s.scene);
  await asked[0]!.answer({ made: {} });
  expect(pass.holding).toBe(true);
  await asked[1]!.answer({ error: 'no cells' });
  expect(pass.holding).toBe(false); expect(ready).toHaveBeenCalledOnce();
  pass.cloud.scene(s.scene); expect(asked).toHaveLength(2);
  pass.cloud.destroy(); stopWork();
});

it('fits the site cloud into a full list without overwriting the large last patch', () => {
  const s = stage(4), pass = new BodyPass(device().dev), world = s.scene.spheres[2]!;
  world.land!.made = { site: 'water-falls', radiusM: world.radiusM, gravity: 9.8 };
  const rows = new Float32Array(WATER_AT - AIR_FLOATS);
  rows[0] = MOST_MIST;
  for (let i = 0; i < MOST_MIST; i++) {
    const at = 4 + i * 4 * MIST_BODY;
    rows[at] = 100; rows[at + 19] = i + 1;
  }
  Object.assign(pass.cloud, { made: { at: [0, 0, 0], from: [0, 0], R: world.radiusM, half: [1, 1, 1], most: 1 } });
  const mixed = pass.cloud.among(rows, s.scene, s.camera, s.frames)!;
  expect(mixed[0]).toBe(MOST_MIST);
  expect(pass.cloud.mist.dropped).toBe(1);
  expect(mixed[4 + 19]).toBe(MOST_MIST);
});

it('retains a demoted sheet and resists a fourth planet at a near tie', async () => {
  const s = stage(4), f = s.frame, layer = new RingLayer(device().dev);
  const worlds = ['a','b','c','d'].map((id, i) => ({
    ...s.scene.spheres[2]!, id, ring: { seed: i, inner: 4e6, outer: 7e6, depth: 1, kelvin: 80, ice: .5 },
  }));
  f.order = worlds; f.sourceRow = [];
  const write = (radii: number[]) => {
    f.eyeKm = radii.map(r => [0, 0, -7000 * f.focal / r]);
    layer.write(f, BANDS, s.scene, undefined, undefined, room);
  };
  vi.spyOn(RingBook, 'make').mockImplementation(async (_ring, _radius, _under, [across]) => ({
    sheets: [{ across, sheet: { r0: 1, tau: new Float32Array(across), dr: 1 / across, thick: .01 } }],
    commons: [new Float32Array(2 * across * LOOK)], rings: { par: [1,0,0,0], kind: 0, power: 1, surge: 0 },
    shine: new Float32Array(), scale: 1, dust: [[1,1,1]], glow: [[1,1,1]],
  }) as unknown as RingBook);
  write([20, 15, 10, 9]); await later();
  write([20, 15, 10, 9]);
  expect(layer.drawnIds).toEqual(['a/0','b/0','c/0']);
  write([15, 20, 10, 10.4]);
  expect(layer.drawnIds).toEqual(['b/0','a/0','c/0']);
  expect(layer.omitted).toBe(1);
  write([15, 20, 10, 11]); await later(); write([15, 20, 10, 11]);
  expect(layer.drawnIds).toEqual(['b/0','a/0','d/0']);
  layer.destroy();
});

it('passes through foreground rings before a feeding pair or neutron star can end the ray', () => {
  for (const part of [feedingPart, neutronPart]) {
    const trace = bodyTraceCode([part, ringPart]);
    const sheet = trace.indexOf('rings_upto(ring_limit(');
    expect(sheet).toBeGreaterThan(0);
    expect(trace.indexOf(part.at.ball!.split('\n')[0]!)).toBeGreaterThan(sheet);
  }
});

it('holds for a first small page but keeps drawing one already present', () => {
  const layer = new SmallLayer(device().dev, () => {}, () => { throw new Error('unexpected job'); });
  const idle = vi.fn(() => false);
  Object.assign(layer, { queue: { idle }, lacking: true });
  expect(layer.holding).toBe(true);
  layer.count = 1; expect(layer.holding).toBe(false);
  layer.count = 0; idle.mockReturnValue(true); expect(layer.holding).toBe(false);
  layer.destroy();
});

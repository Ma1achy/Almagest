import { starLight } from '../../src/kinds/star/star-light';
import { cameraFocalPx, cameraRotationMatrix } from '../../src/core/camera';
import { Jobs, type JobSource } from '../../src/engine/jobs';
import { readFileSync } from 'node:fs';
import { afterAll, expect, it, vi } from 'vitest';
import { holdFrame } from '../../src/engine/contents';
import { FarSky, FAR_SKY } from '../../src/engine/volume/far-sky';
import { halton } from '../../src/engine/volume/dust-volume';
import type { ClosureScene, ClosurePipes } from '../../src/engine/volume/closure';
import { BodyPass } from '../../src/engine/body/pass';
import { TILE_KINDS } from '../../src/engine/body/tile-code';
import { LAYER_TEXELS } from '../../src/engine/body/tables';
import { RingRows, RingsRows } from '../../src/kinds/ring/ring';
import { LOOK, rung, rungOf, RUNGS } from '../../src/kinds/ring/table';
import { lightAtPoint } from '../../src/engine/body/light-at-point';
import type { BodyFrame } from '../../src/engine/body/body-frame';
import { systemFrames } from '../../src/engine/body/scene';
import { useCore } from '../../src/kinds/black-hole/index';
import { makePage } from '../../src/kinds/planet/land/page';
import { world } from '../../src/kinds/planet/land/relief';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/makers/galaxy/milky-way';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { SCENARIO_BY_ID, withGenerator } from '../../src/makers/galaxy/presets';
import { NEAR_CAP, NearGroups } from '../../src/makers/galaxy/subsystems/near-groups';
import { flightFrames } from '../../src/universe/scene-frames';
import { flight, paths, flicker, pictureLight, required, type Sample } from '../body/continuity';
import { device, BANDS, stage } from './engine/stage';

afterAll(() => vi.unstubAllGlobals());

it('finds a missing sheet, late cloud and a one-frame light jump at smooth size, even at constant total', () => {
  const planted = [1, 0, 1].map((n, i) => ({ parts: ['rings'], counts: { rings: 2, 'rings/world/0': n, clouds: +!!i },
    radiusPx: { world: 10 + i }, light: { world: n }, dropped: {} }));
  expect(flicker(planted).map(x => x.key)).toEqual(['rings/world/0', 'clouds', 'world', 'rings/world/0', 'world']);
  expect(flicker([planted[1]!], ['rings/world/0'])).toHaveLength(1);
});

it('reports a sustained loss within a group even when some members stay', () => {
  const samples = [4, 2, 2, 3, 4].map(count => ({ parts: [], counts: { craft: count }, radiusPx: {}, light: {}, dropped: {} }));
  expect(flicker(samples)).toEqual([{ frame: 1, key: 'craft', reason: '4 to 2 to 4' }]);
});

it('reads the same ring annulus in each bench image and skips unresolved sheets', () => {
  const { scene } = flight('plane', 40, 20)(0);
  const frame = { counts: {}, radiusPx: { 'rings/world': 12 }, parts: [], dropped: {} };
  const pixels = new Uint8Array(40 * 20 * 4);
  for (let y = 9; y <= 11; y++) pixels.fill(100, (y * 40 + 28) * 4, (y * 40 + 31) * 4);
  const read = () => pictureLight('plane', scene, frame, pixels, 40, 20);
  expect(read()).toEqual({ world: 0, 'rings/world': 100 });
  frame.radiusPx['rings/world'] = 1;
  expect(read()).toEqual({ world: 0 });
});

function stand() {
  const g = device(), { dev, enc } = g;
  vi.stubGlobal('GPUShaderStage', { COMPUTE: 4 });
  class Buffer {}
  vi.stubGlobal('GPUBuffer', Buffer);
  const pending: { label: string; finish(error?: string): void }[] = [];
  const pipe = ({ label }: GPUComputePipelineDescriptor) => ({ label, getBindGroupLayout: () => ({}) });
  const buffer = dev.createBuffer;
  Object.assign(dev, {
    limits: { maxTextureArrayLayers: 256, maxTextureDimension2D: 8192, maxBufferSize: 2 ** 28, maxStorageBufferBindingSize: 2 ** 27 },
    features: new Set(), createComputePipeline: pipe, createCommandEncoder: () => enc,
    createBuffer: (d: GPUBufferDescriptor) => Object.assign(new Buffer(), buffer(d), { getMappedRange: () => new ArrayBuffer(d.size), unmap() {} }),
    createComputePipelineAsync: async (d: GPUComputePipelineDescriptor) => {
      if (d.label?.startsWith('body trace, ')) await new Promise<void>((resolve, reject) =>
        pending.push({ label: d.label!, finish: error => error ? reject(new Error(error)) : resolve() }));
      return pipe(d);
    },
  });
  Object.assign(dev.queue, { submit() {}, onSubmittedWorkDone: async () => {} });
  Object.assign(enc, { copyBufferToBuffer() {}, copyTextureToTexture() {}, copyBufferToTexture() {}, finish() {} });
  const tables = new Map<number, Float32Array>();
  Object.assign(dev.queue, { writeTexture({ texture, origin }: { texture: GPUTexture; origin?: number[] }, data: Float32Array) {
    if (texture.label === 'heat of spheres' && origin && data.length >= 4 * LAYER_TEXELS) tables.set(origin[2]!, data);
  } });
  return { ...g, pending, tables };
}

it('keeps empty tiles only across completed pictures of the same scene', () => {
  const { dev, enc } = stand(), s = stage(4, [32, 16]), pass = new BodyPass(dev);
  delete s.scene.spheres[2]!.land;
  pass.without = () => true;
  pass.scene = s.scene;
  pass.size(s.camera.width, s.camera.height);
  const write = () => pass.write(s.camera, s.frames, 1, 1, BANDS);
  const clear = vi.spyOn(enc, 'clearBuffer');
  const encode = () => {
    clear.mockClear();
    pass.encode(enc);
    expect(pass.contents?.counts.balls).toBe(s.scene.spheres.length);
    return clear.mock.calls.map(([buffer]) => buffer.label);
  };
  write(); encode();
  write(); expect(encode()).not.toContain('empty body tiles');
  pass.scene = null;
  write();
  expect(pass.contents).toBeUndefined();
  expect(pass.partsWaited).toBe(false);
  pass.scene = s.scene;
  write(); expect(encode()[0]).toBe('empty body tiles');
  write(); write(); expect(encode()[0]).toBe('empty body tiles');
  write();
  const drops = new Float32Array(28); drops[0] = 1;
  pass.mist(drops);
  expect(pass.holding).toBe(true);
  encode();
  write(); expect(pass.holding).toBe(false);
  expect(encode()[0]).toBe('empty body tiles');
  pass.scene = { ...s.scene };
  write(); expect(encode()[0]).toBe('empty body tiles');
  pass.destroy();
});

function farSky(dev: GPUDevice) {
  const texture = dev.createTexture({ size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
  const host = { halton, light() {}, regions: { grid: () => ({ texture, tile: 1 }), group: () => ({} as GPUBindGroup), fill() {} } };
  const scene = { starMap: texture, starLayers: texture } as ClosureScene;
  const pipes = { buildPipe: { label: 'tile' } } as ClosurePipes;
  const read = dev.createComputePipeline({
    label: 'far sky', layout: 'auto', compute: { module: dev.createShaderModule({ code: '' }) },
  });
  const sky = new FarSky(dev, host, scene, pipes, read, { ...FAR_SKY, on: true });
  sky.bind(texture, {} as GPUBuffer, Array.from({ length: 3 }, () => texture.createView()));
  return sky;
}

function ringLight(f: BodyFrame, buffer: ArrayBufferView, tables: Map<number, Float32Array>, light: Record<string, number>) {
  const words = new Uint32Array(buffer.buffer, buffer.byteOffset), values = new Float32Array(buffer.buffer, buffer.byteOffset);
  const first = words[RingsRows.float('head', 'first')]!;
  for (let i = 0; i < words[0]!; i++) {
    const at = 4 * (RingsRows.at.list + i * RingRows.rows), pole = at + RingRows.float('pole');
    const row = words[pole + 3]!, eye = f.eyeKm[row]!;
    const mu = Math.abs(eye.reduce((n, x, j) => n + x * values[pole + j]!, 0)) / Math.hypot(...eye);
    const start = at + RingRows.float('first'), from = words[start + 1]!, step = words[start + 2]!, steps = words[start + 3]!;
    if (!steps) continue;
    const across = words[at + RingRows.float('size', 'across')]!, gap = words[at + RingRows.float('texels', 'gap')]!;
    const read = (j: number) => {
      const layer = first + (words[start]! + j * gap) / LAYER_TEXELS;
      // source: table.ts halves leaves the mean before one unused row. Green light scattered once, before phase and shadows.
      return tables.get(layer)![(2 * across - 2) * LOOK + 2]!;
    };
    const j = Math.max(0, Math.min(steps - 2, Math.floor((rungOf(mu) - from) / step)));
    const low = rung(from + j * step), high = rung(Math.min(RUNGS - 1, from + (j + 1) * step));
    const mix = Math.min(1, Math.max(0, (mu - low) / (high - low)));
    light['rings/' + f.order[row]!.id + '/mean/' + i] = (1 - mix) * read(j) + mix * read(j + 1);
  }
}

it('follows every flight through delayed, reversed and refused pipelines', async () => {
  const bin = readFileSync(new URL('../../src/kinds/black-hole/hole-disc.wasm', import.meta.url));
  useCore(Uint8Array.from(bin).buffer);
  const { dev, enc, pending, log, wrote, tables } = stand();
  const modules = vi.spyOn(dev, 'createShaderModule');
  let wake = () => {};
  const pass = new BodyPass(dev, () => wake());
  const width = 96, height = 60;
  const sources: JobSource[] = [starLight];
  const jobs = new Jobs({ size: 1, stop() {}, run: async (source, job, data) => sources.find(s => s.id === source)!.jobs![job]!.run(data) });
  pass.jobs = () => jobs;
  pass.landLayers = 1;
  const due: (() => void)[] = [], worlds = new Map<string, ReturnType<typeof world>>();
  pass.pageMaker = () => {
    const work = new Set<() => void>();
    return {
      stop() { for (const job of work) due.splice(due.indexOf(job), 1); },
      ask({ land, radiusM, face, level, i, j }, done) {
        const run = () => {
          work.delete(run);
          const key = JSON.stringify([land, radiusM]);
          if (!worlds.has(key)) worlds.set(key, world(land, radiusM));
          done(makePage(worlds.get(key)!, face, level, i, j), 0);
        };
        work.add(run); due.push(run);
      },
    };
  };
  await pass.compile();
  const sky = farSky(dev), target = {} as GPUBuffer, weights = new Float32Array(NEAR_CAP);
  let near: NearGroups | undefined, held = 0, reversed = 0, failed = false;
  const errors = vi.spyOn(console, 'error');
  for (const path of paths) {
    const pose = flight(path, width, height), samples: Sample[] = [];
    for (let i = 0; i <= 8; i++) {
      const { scene, camera } = pose(i / 8);
      if (!scene) {
        near ??= new NearGroups(generateProceduralSplats(withGenerator(SCENARIO_BY_ID.get('milky_way')!.params, 'measured')).structureCtx);
        const m = cameraRotationMatrix(camera);
        near.update({ eye: camera.flyPos!, ahead: [-m[6]!, -m[7]!, -m[8]!], half: Math.atan(.5 * Math.hypot(width, height) / cameraFocalPx(camera)), limit: 11 }, true);
        const stars = near.upload(dev, target, 0, weights);
        expect(near.submitted).toBe(stars);
        const obs = new Float32Array(80);
        obs[49] = cameraFocalPx(camera);
        const submit = () => sky.frame(enc, camera, obs, near!.key, 'milky_way', true, {} as GPUBindGroup);
        log.length = 0;
        const shown = submit();
        expect(log.includes('use far sky')).toBe(shown);
        samples.push({ counts: { nearStars: stars, skyTiles: Number(shown) }, light: {}, parts: [], dropped: { nearStars: near.omitted }, radiusPx: {} });
        if (i === 8) {
          let left = FAR_SKY.slots;
          while (sky.pending && left-- > 0) submit();
          expect(sky.pending).toBe(false);
          expect(submit()).toBe(true);
        }
        continue;
      }
      pass.scene = scene; pass.size(width, height);
      due.shift()?.();
      for (;;) {
        const changed = new Promise<void>(done => { wake = done; });
        log.length = 0;
        pass.write(camera, flightFrames(K, systemFrames(scene)), 1, 1, BANDS, 1 / 8);
        const wait = holdFrame(pass);
        pass.encode(enc);
        expect(log).toContain('light sort bodies');
        expect(log).toContain('light body trace');
        for (const i of TILE_KINDS.keys()) expect(log).toContain('indirect body commands ' + 16 * i);
        expect(log).toContain('run ' + Math.ceil(width / 8) + ',1');
        if (pending.length > 1) reversed++;
        while (pending.length) {
          const job = pending.pop()!;
          const reject = !failed && job.label.includes('rings') && job.label.includes('zodiac');
          if (reject) failed = true;
          job.finish(reject ? 'planted refusal' : undefined);
        }
        if (wait) {
          held++;
          if (pass.land.holding) due.shift()?.();
          await changed;
          continue;
        }
        const f = pass.frame!, data = pass.contents!, light: Record<string, number> = {};
        if (data.parts.includes('rings')) {
          const buffer = wrote.get('rings')!;
          ringLight(f, buffer, tables, light);
          expect(Object.values(light).every(Number.isFinite)).toBe(true);
          expect(data.counts.rings).toBe(new Uint32Array(buffer.buffer, buffer.byteOffset)[0]);
          expect(log.some(x => x.startsWith('use body trace, ') && x.includes('rings'))).toBe(true);
        }
        for (const [row, s] of f.order.entries()) if (!f.sourceRow.includes(row))
          light[s.id] = f.sourceRow.reduce((sum, _, k) => sum + lightAtPoint(f, row, [0, 0, 1], k).light[1], 0);
        samples.push({ ...data, light });
        break;
      }
    }
    const expected = required(path);
    if (path === 'ground' || path === 'binary') {
      expect(samples[0]!.counts['ground/world']).toBe(1);
      expect(pass.land.row('world')).toBeDefined();
      expect(samples.at(-1)!.counts['ground/world']).toBe(1);
      expect(samples.at(-1)!.counts.pages).toBeGreaterThan(0);
    }
    const findings = flicker(samples, expected);
    if (path === 'rings' || path === 'plane' || path === 'moon') {
      expect(samples.every(s => s.light['rings/world/mean/0']! > 0)).toBe(true);
    }
    console.log(path, samples.length, findings);
    expect(findings.filter(x => expected.includes(x.key))).toEqual([]);
  }
  expect(errors).toHaveBeenCalledTimes(1);
  expect(errors.mock.calls[0]![1]).toMatchObject({ message: expect.stringContaining('planted refusal') });
  errors.mockRestore();
  expect(held).toBeGreaterThan(0);
  expect(reversed).toBeGreaterThan(0);
  expect(failed).toBe(true);
  const traces = modules.mock.calls.filter(([d]) => d.label?.startsWith('body trace'));
  expect(traces.some(([d]) => d.label?.includes('rings'))).toBe(true);
  for (const [d] of traces) expect(d.code).toContain('body_tiles[tile / 4u]');
  sky.destroy(); near?.destroy(); pass.destroy();
}, 360000);

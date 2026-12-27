import { expect, it, vi } from 'vitest';
import type { ModuleNode } from 'vite';
import { affected, type Edit } from '../../../tools/page/hot';
import { readers, replaceRecords } from '../../../tools/page/changes';
import { stageSurface } from '../../../tools/page/shader-edit';
import { greyBall, template } from '../../../src/kinds/template';
import type { AnyKind } from '../../../src/engine/kind';
import { Things } from '../../../src/engine/things';
import { onSite } from '../../../src/engine/scene';
import * as surface from '../../../src/engine/surface/pipes';
import { jobKey } from '../../../src/engine/jobs';
import { placing } from '../../../src/engine/place';
import type { CrewCall, CrewNews, CrewStep } from '../../../src/engine/crew';

const edit: Edit = { file: 'src/kinds/template/template.wgsl', kinds: ['template'], stamp: 42, text: 'first\nBAD', fields: false, surface: false };

it('stops at the registry and follows declared field readers to their readers', () => {
  const node = (url: string, ...parents: ModuleNode[]) => ({ url, importers: new Set(parents) }) as ModuleNode;
  const registry = node('/src/kinds/index.ts', node('/src/kinds/other/index.ts'));
  const maker = node('/src/makers/a.ts', node('/src/kinds/a/index.ts', registry));
  maker.importers.add(maker);
  expect(affected([maker]).kinds).toEqual(['a']);
  const kinds = [
    { id: 'other' }, { id: 'c', fields: { reads: ['water.depth'] } },
    { id: 'b', fields: { changes: [{ field: 'water.depth', reads: ['land.height'] }] } },
    { id: 'a', fields: { owns: [{ field: 'land.height' }] } },
  ] as AnyKind[];
  expect([...readers(kinds, new Set(['a']), false)].sort()).toEqual(['a', 'b', 'c']);
});

it('preserves unrelated entries, remeasures changed records and isolates late mesh replies', () => {
  const things = new Things(), other = { ...template, id: 'other' } as AnyKind;
  const cell = { frame: 'site', level: 0, at: [0, 0, 0] as const };
  const data = greyBall(1);
  for (const k of [template, other]) things.put(cell, k, [onSite(0, [0, 0, 0], data)]);
  const before = [...things.index.all()][0], fresh = { ...template, reachM: () => 7 } as AnyKind;
  let changes = 0;
  things.onChange = () => { changes++; };
  const apply = replaceRecords(things, [fresh, other], new Set([template.id]), 42);
  expect(changes).toBe(0);
  apply();
  expect(changes).toBe(1);
  expect([...things.index.all()][0]).toBe(before);
  expect([...things.index.all()][1]!.reachM).toBe(7);
  expect(jobKey(fresh, 'fine', data)).not.toBe(jobKey(template, 'fine', data));
});

it('keeps every old pipeline on a failed edit and reports the original line, then accepts a fix', async () => {
  const pipeline = {}, other = {}, original = {};
  let bad = true, scopes = 0;
  const device = {
    createBindGroupLayout: () => ({}), createPipelineLayout: () => ({}),
    pushErrorScope: () => scopes++, popErrorScope: async () => { scopes--; return null; },
    createShaderModule: ({ code }: GPUShaderModuleDescriptor) => ({
      getCompilationInfo: async () => ({ messages: bad ? [{ type: 'error', lineNum: code.split('\n').indexOf('BAD') + 1, linePos: 2, message: 'unknown name' }] : [] }),
    }),
    createComputePipelineAsync: async () => pipeline, createRenderPipelineAsync: async () => pipeline,
  } as unknown as GPUDevice;
  const live = new surface.Pipes(device, () => {});
  live['kinds'].set('template', original as surface.KindPipes);
  live['kinds'].set('other', other as surface.KindPipes);
  const load = () => stageSurface(device, edit, live, surface, [{ ...template, gpu: { wgsl: bad ? edit.text + '\n' : template.gpu.wgsl } }], new Set(edit.kinds), surface);
  await expect(load()).rejects.toThrow('template.wgsl:2:2');
  expect(scopes).toBe(0);
  expect(live['kinds'].get('template')).toBe(original);
  bad = false;
  const commit = await load();
  expect(live['kinds'].get('template')).toBe(original);
  commit(live);
  expect(live['kinds'].get('template')).toEqual({ see: pipeline, light: pipeline, shade: pipeline });
  expect(live['kinds'].get('other')).toBe(other);
});

it('rebuilds only the pipelines using a changed scene source', async () => {
  const { scenePrograms } = await import('../../../src/engine/gpu/scene-programs');
  const before = { cull: 'a', lod: 'b', raster: 'c', exposure: 'd', prefix: 'e', sky: 'f', tiles: 'g' };
  const made: string[] = [], codes: string[] = [];
  const device = {
    createShaderModule({ code }: GPUShaderModuleDescriptor) { codes.push(code); return {}; },
    createComputePipelineAsync: async () => ({}),
    createRenderPipelineAsync: async () => ({}),
  } as unknown as GPUDevice;
  await Promise.all(scenePrograms(device, 'rgba8unorm', false, { ...before, exposure: 'edited' }, key => made.push(key), before));
  expect(codes).toEqual(['edited']);
  expect(made.sort()).toEqual(['autoExpAdaptPipe', 'autoExpHistPipe']);
  made.length = 0;
  await Promise.all(scenePrograms(device, 'rgba8unorm', false, before, key => made.push(key)));
  expect(new Set(made).size).toBe(19);
});

it('does not pass a late reply from the old maker to the new request', async () => {
  const { Jobs } = await import('../../../src/engine/jobs');
  const calls: ((value: object) => void)[] = [];
  const jobs = new Jobs({ size: 2, stop() {}, run: () => new Promise(resolve => { calls.push(resolve); }) });
  const old = { ...template, revision: 1 }, fresh = { ...template, revision: 2 };
  const ask = (k: typeof old) => { const key = jobs.ask(k, 'fine', {}, 1); jobs.begin(k); return key; };
  const first = ask(old), second = ask(fresh);
  expect(calls.length).toBe(2);
  calls[1]!({ from: 'new' });
  calls[0]!({ from: 'old' });
  await Promise.resolve();
  const made = new Map(jobs.take(fresh, Infinity).map(d => [d.key, d.made]));
  expect(made.get(second)).toEqual({ from: 'new' });
  expect(made.get(first)).toEqual({ from: 'old' });
});

it('keeps paused work on its original maker and uses new makers and system jobs after an edit', async () => {
  const replies: unknown[] = [];
  const scope = { onmessage: null! as (message: { data: CrewCall | CrewNews | CrewStep }) => Promise<void>,
    postMessage: (reply: unknown) => replies.push(reply) };
  vi.stubGlobal('self', scope);
  vi.doMock('../../../tools/page/worker-edit', () => ({
    workerEdit: async (revision: number) => ({ placing, KINDS: [{ ...template, jobs: { fine: {
      run: () => ({ revision }), *steps() { yield; return { revision }; },
    } } }] }),
  }));
  try {
    await import('../../../src/kinds/worker');
    const send = (data: CrewCall | CrewNews | CrewStep) => scope.onmessage({ data });
    const request = { source: template.id, job: 'fine', data: {} };
    await send({ topic: 'kind edit', value: 1 });
    await send({ id: 1, ...request, slices: true });
    await send({ topic: 'kind edit', value: 2 });
    await send({ id: 2, ...request });
    await send({ id: 1, step: 'resume' });
    const spec = { seed: 10, mass: 1, age: 4, metals: 0 };
    await send({ id: 3, source: 'star-system', job: 'record', data: spec });
    expect(replies).toMatchObject([
      { ready: true }, { id: 1, paused: true }, { id: 2, made: { revision: 2 } }, { id: 1, made: { revision: 1 } },
      { id: 3, made: { spec } },
    ]);
  } finally {
    vi.doUnmock('../../../tools/page/worker-edit');
    vi.unstubAllGlobals();
  }
});

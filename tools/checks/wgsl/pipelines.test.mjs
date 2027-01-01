import { test, expect, vi } from 'vitest';
import { pipelineTexts, settings } from '../../../tests/unit/engine/render/pipelines';
import { shaders } from '../../../tests/unit/engine/render/shaders';
import { shaders as things } from '../../../tests/unit/engine/render/things/codes';
import { buildPipeline, pipelineEntries, timedBuild } from './pipelines.mjs';

test('every shipping entry has a pipeline and a per-stage storage count', async () => {
  const texts = pipelineTexts({ ...shaders(), ...await things() });
  const entries = new Set(), oversize = [];
  for (const [name, code] of Object.entries(texts)) {
    const plans = pipelineEntries(code, settings);
    const names = new Set(plans.flatMap(p => [p.compute, p.vertex, p.fragment]).filter(Boolean));
    for (const [, entry] of code.matchAll(/@(?:compute|vertex|fragment)\s+(?:@workgroup_size\([^)]*\)\s+)?fn\s+(\w+)/g)) {
      expect(names.has(entry), name + ' needs a pipeline for ' + entry).toBe(true);
      entries.add(entry);
    }
    for (const p of plans) if (p.buffers > 8) oversize.push([name, p.compute ?? p.fragment, p.buffers]);
  }
  expect(oversize, 'Reduce to eight storage buffers per stage').toEqual([]);
  for (const name of ['groundGeometry', 'surfaceHit', 'thingHit', 'crossingHit', 'readPixel']) expect(entries.has(name), name).toBe(true);
}, 60000);

test('count only storage buffers used by this entry, including indirect reads', () => {
  const rows = Array.from({ length: 10 }, (_, i) => '@group(0) @binding(' + i + ') var<storage, read> row' + i + ': u32;');
  const sum = rows.slice(1).map((_, i) => 'row' + i).join('+');
  const code = rows.join('\n') + 'fn useRows() -> u32 { return ' + sum + '; } @compute @workgroup_size(1) fn readRows() { let n = useRows(); }';
  expect(pipelineEntries(code, settings)).toEqual([{ compute: 'readRows', buffers: 9 }]);
});

test('report a refused pipeline and stop waiting for a stuck browser after five minutes, and not before', async () => {
  const failed = await timedBuild({ evaluate: () => Promise.reject(Error('invalid target')) }, {});
  expect(failed).toMatchObject({ kind: 'refused', message: expect.stringContaining('invalid target') });
  vi.useFakeTimers();
  try {
    const slow = timedBuild({ evaluate: () => new Promise(() => {}) }, {});
    const told = vi.fn();
    slow.then(told);
    await vi.advanceTimersByTimeAsync(299_999);
    expect(told).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await slow).toMatchObject({ kind: 'slow' });
  } finally { vi.useRealTimers(); }
});

test('request actual pipelines for the two hit targets and the compute entry', async () => {
  const render = vi.fn(async () => ({})), compute = vi.fn(async () => ({}));
  vi.stubGlobal('device', { createShaderModule: ({ code }) => code, createRenderPipelineAsync: render,
    createComputePipelineAsync: compute, lost: new Promise(() => {}) });
  try {
    const texts = pipelineTexts({});
    for (const label of ['ground-columns', 'light-resolve']) {
      const code = texts[label];
      for (const plan of pipelineEntries(code, settings)) await buildPipeline({ code, plan, label });
    }
    expect(render).toHaveBeenCalledWith(expect.objectContaining({
      vertex: { entryPoint: 'surfaceVertex', module: settings.vertex, constants: { nearM: settings.nearM } },
      fragment: { entryPoint: 'groundGeometry', module: texts['ground-columns'], targets: [{ format: 'rgba32uint' }, { format: 'rgba32uint' }] },
    }));
    expect(compute).toHaveBeenCalledWith(expect.objectContaining({ compute: expect.objectContaining({ module: texts['light-resolve'] }) }));
  } finally { vi.unstubAllGlobals(); }
});

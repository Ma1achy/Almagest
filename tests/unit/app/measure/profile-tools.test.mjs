import { expect, it } from 'vitest';
import { bareTwin } from '../../../../tools/cli/twin/page.mjs';
import { byFunction, byPlace, differences, threadsOfTrace } from '../../../../tools/cli/profile/by-function.mjs';
import { settings } from '../../../../tools/cli/session/driver.mjs';
import { hotFiles, hotOf } from '../../../../tools/cli/profile/hot-files.mjs';
import { twinSampler } from '../../../../tools/cli/profile/cpu.mjs';
import { bundle } from '../../../../tools/cli/twin/bundle.mjs';

const call = (functionName, url = 'a') => ({ functionName, url, lineNumber: 0, columnNumber: 0 });
const locate = ({ url }) => ({ file: url, line: 1 });

it('adds samples up by function, once for a function that calls itself, and by maker', () => {
  const profile = { nodes: [
    { id: 1, callFrame: call('(root)', ''), children: [2, 5, 6] },
    { id: 2, callFrame: call('tile', 'src/makers/web/a.ts'), children: [3] },
    { id: 3, callFrame: call('noise', 'src/core/n.ts'), children: [4] },
    { id: 4, callFrame: call('noise', 'src/core/n.ts') },
    { id: 5, callFrame: call('(idle)', '') },
    { id: 6, callFrame: call('post', 'node:inspector') },
  ], samples: [2, 4, 3, 5, 6], timeDeltas: [1000, 2000, 3000, 4000, 9000] };
  const got = byFunction([{ thread: 'page', profile }], locate);
  expect(got.functions.map(f => [f.name, f.selfMs, f.totalMs])).toEqual([['noise', 5, 5], ['tile', 1, 6]]);
  expect(got.threads).toEqual([{ thread: 'page', busyMs: 6, idleMs: 4 }]);
  expect(got.makers).toEqual([{ name: 'makers/web', ms: 6 }]);
  expect(got.longestTasks).toEqual([{ thread: 'page', ms: 6, within: 'core' }]);
});

it('tells WebAssembly by the script that called it, and reads allocations by place', () => {
  const profile = { nodes: [{ id: 1, callFrame: call('kernel', 'src/universe/k.ts') }, { id: 2, parent: 1, callFrame: call('wasm-function[3]', 'wasm://wasm/x') }],
    samples: [2], timeDeltas: [1000] };
  expect(byFunction([{ thread: 't', profile }], locate).functions[0]).toMatchObject({ name: 'wasm-function[3] under kernel', file: 'src/universe/k.ts' });
  const places = byPlace({ callFrame: call('a'), selfSize: 0, children: [{ callFrame: call('b', 'src/x.ts'), selfSize: 10 }, { callFrame: call('b', 'src/x.ts'), selfSize: 5 }] }, locate);
  expect(places).toEqual([{ name: 'b', file: 'src/x.ts', line: 1, bytes: 15 }]);
});

it('takes the page and each worker out of a trace, and compares two profiles', () => {
  const chunk = (id, samples) => ({ name: 'ProfileChunk', pid: 1, id, args: { data: { cpuProfile: { nodes: [{ id: 1, callFrame: call('f', 'src/a/b.ts') }], samples }, timeDeltas: samples.map(() => 500) } } });
  const events = [{ name: 'thread_name', ph: 'M', pid: 1, tid: 7, args: { name: 'DedicatedWorker thread' } },
    { name: 'Profile', pid: 1, tid: 7, id: '0x1' }, { name: 'Profile', pid: 1, tid: 8, id: '0x2' }, chunk('0x1', [1, 1]), chunk('0x2', [1])];
  const parts = threadsOfTrace(events);
  expect(parts.map(p => p.thread)).toEqual(['DedicatedWorker thread 1', 'thread 2']);
  const before = byFunction([parts[1]], locate), after = byFunction([parts[0]], locate);
  expect(differences(before, after).selfMs).toEqual([{ function: 'src/a/b.ts f', before: 0.5, after: 1, delta: 0.5 }]);
});

it('reads file and line back through a named bundle of the twin', async () => {
  const sampler = await twinSampler();
  const made = await bundle(`\n\nexport function spinHere() {\n  let s = 0;\n  for (let i = 0; i < 3e7; i++) s += Math.sqrt(i);\n  return s;\n}\n` + `// ${'x'.repeat(4000)}`, {}, '', 'worker 7 a.ts');
  expect(made.spinHere()).toBeGreaterThan(0);
  const sampled = await sampler.stop();
  const spin = byFunction(sampled.parts, sampled.locate).functions.find(f => f.name === 'spinHere');
  expect(spin).toMatchObject({ file: '<stdin>', line: 3, thread: 'worker 7 a.ts' });
  expect(JSON.stringify(sampled.raw)).toContain('almagest-twin:worker 7 a.ts');
}, 120_000);

it('lists the files of every frame, with what each allocates, and keeps the makers apart', () => {
  const at = (file, thread, name = 'f') => ({ file, name, line: 3, thread, calls: 2 });
  const crew = 'worker 2 src/session/workers/crew.worker.ts';
  const got = hotOf([[at('src/a.ts', 'page'), at('src/b.ts', 'page'), at('src/make.ts', crew)], [at('src/a.ts', 'page'), at('src/make.ts', crew)]],
    [{ file: 'src/a.ts', name: 'f', line: 3, bytes: 100 }]);
  expect(got.map(f => [f.file, f.everyFrame, f.framesRun, f.framesMaking, f.bytesPerFrame])).toEqual([
    ['src/a.ts', true, 2, 0, 50], ['src/b.ts', false, 1, 0, 0], ['src/make.ts', false, 0, 2, 0]]);
  expect(got[0].allocates).toEqual([{ name: 'f', line: 3, bytesPerFrame: 50 }]);
});

it('counts which files ran in each frame of the running page in the twin', async () => {
  const host = await bareTwin({}, settings.define);
  try {
    const got = await hotFiles(host, 3);
    expect(got.frames).toBe(3);
    const every = got.files.filter(f => f.everyFrame).map(f => f.file);
    expect(every).toContain('src/engine/render/frame/render.gpu.ts');
    expect(every).toContain('src/engine/render/level/choice.ts');
    expect(every).not.toContain('src/ui/agent/serve.dev.ts');
  } finally { await host.close(); }
}, 280_000);

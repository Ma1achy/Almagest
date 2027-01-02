import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SAYS, against, hiddenSources, places, type Listed, type Rule } from '../../tools/checks/rules.mjs';
import { privatePlaces } from '../../tools/checks/code/private.mjs';
import { repeatedPlaces } from '../../tools/checks/slop/index.mjs';
import { triageRules } from '../../tools/checks/architecture/triage.mjs';

type Files = Record<string, string>;
const found = (files: Files) => places(new Map(Object.entries(files)));
const rules = (files: Files) => found(files).map(p => p.rule);

it.each(['crag', 'samples'])('uses deterministic powers in the %s terrain page code', name => {
  const file = `src/kinds/land/planet/land/page/${name}.ts`;
  expect(rules({ [file]: readFileSync(file, 'utf8') })).not.toContain('exact');
});
it('reads the cell underfoot without a dependency on sound', () => {
  const paths = ['src/engine/simulate/solid/underfoot.ts', 'src/engine/sound/room/cells.ts'];
  const files = Object.fromEntries(paths.map(path => [path, readFileSync(path, 'utf8')]));
  expect(rules(files)).not.toContain('engine-layer');
});
it('keeps rock-wall, reef, and first-light sources and fixtures portable', () => {
  const folders = [
    'src/kinds/land/rock-wall',
    'src/makers/land/terrain/rock-look',
    'src/makers/life/reef',
    'src/kinds/cosmos/primordial',
    'tests/unit/kinds/land/rock-wall',
    'tests/unit/makers/life/reef',
    'tests/unit/kinds/cosmos/primordial',
  ];
  const paths = folders.flatMap(folder => readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(ts|mjs|wgsl|rs|py)$/.test(entry.name))
    .map(entry => join(entry.parentPath, entry.name)));
  paths.push('tests/unit/engine/simulate/settlements/street.test.ts');
  const files = new Map(paths.map(path => [path, readFileSync(path, 'utf8')]));
  const faults = () => privatePlaces(files).filter(fault => fault.rule === 'private-path' || fault.rule === 'scratch');
  expect(faults()).toEqual([]);

  const sample = 'tests/unit/example.ts';
  files.set(sample, ['/Volumes', 'Example Disk', '.job', 'rounds'].join('/'));
  expect(faults().map(({ file, rule }) => ({ file, rule }))).toEqual([
    { file: sample, rule: 'private-path' },
    { file: sample, rule: 'scratch' },
  ]);
});

it('shares the addressed request shape across rock-wall and first-light verbs', () => {
  const consumers = [
    'src/kinds/cosmos/primordial/verb.ts',
    'src/kinds/land/rock-wall/verb.ts',
  ];
  const paths = [
    'src/engine/render/camera/flight/lens/inspect.ts',
    'src/kinds/cosmos/jet/inspect.ts',
    ...consumers,
  ];
  const files = new Map(paths.map(path => [path, readFileSync(path, 'utf8')]));
  expect(repeatedPlaces(files).filter(fault => consumers.includes(fault.file))).toEqual([]);
});

const there: Files = { 'src/session/universe.ts': 'export type Stage = 1;', 'src/core/sum.ts': 'export const sum = (a: number, b: number) => a + b; export const all = (a: number[]) => a[0];', 'src/engine/pack.ts': 'export const pack = (a: number) => a;', 'src/engine/w.worker.ts': 'export interface Reply { a: number }', 'src/engine/s.ts': "spawn('w', () => new Worker(new URL('./w.worker.ts', import.meta.url)), stop);", 'src/ui/drawing/screen.ts': 'export const screen = 1;', 'src/engine/run/things/kind.ts': 'export type Kind = 1;', 'src/core/random/rng.ts': 'export const rng = 1;', 'src/kinds/life/tree/index.ts': 'export const tree = 1;', 'src/kinds/life/tree/bark.wgsl': 'const b = 1;' };

describe('each rule catches what is planted against it', () => {
  it.each<[Rule, string, string]>([
    ['layer', 'src/core/a.ts', "import type { Kind } from '../engine/run/things/kind';"],
    ['layer', 'src/core/b.ts', "export * from '../engine/run/things/kind';"],
    ['layer', 'src/core/c.ts', "const k = await import('../engine/run/things/kind');"],
    ['layer', 'src/core/d.ts', "let k: import('../engine/run/things/kind').Kind;"],
    ['kinds', 'src/kinds/life/fern/index.ts', "import { tree } from '../tree';"],
    ['layer', 'src/engine/a.ts', "import { screen } from '../ui/drawing/screen';"],
    ['layer', 'src/makers/tree/a.ts', "import type { Kind } from '../../engine/run/things/kind';"],
    ['layer', 'src/makers/a.wgsl', '// #import ../kinds/life/tree/bark.wgsl'],
    ['place', 'src/things/a.ts', 'export const thing = 1;'],
    ['chance', 'src/ui/b.ts', 'const x = Math.random();'],
    ['retired-splat', 'src/makers/a.ts', 'const generateProceduralSplats = 1;'],
    ['retired-splat', 'src/makers/a.wgsl', 'const PROJECTED_SPLAT_2D_FLOATS = 16u;'],
    ['retired-splat', 'src/makers/a.rs', 'fn splat() {}'],
    ['retired-splat', 'src/makers/default.json', '{"subsplats_per_complex":8}'],
    ['retired-splat', 'src/makers/splat.ts', 'export const point = 1;'],
    ['unchecked', 'src/makers/a.ts', '// @ts-nocheck\nexport const wall = 1;'],
    ['unchecked', 'src/makers/a.ts', 'export const wall = 1;\n  // @ts-ignore\nwall.door;'],
    ['exact', 'src/universe/a.ts', 'const a = (x: number) => Math.exp(x);'],
    ['exact', 'src/universe/a.ts', 'const a = [1, 2].map(Math.log10);'],
    ['exact', 'src/universe/a.ts', 'const a = (x: number) => x ** 3;'],
    ['exact', 'src/universe/a.ts', 'const a = (x: number) => x ** 2;'],
    ['exact', 'src/universe/a.ts', 'const a = (x: number, y: number) => Math.hypot(x, y);'],
    ['exact', 'src/core/math/integration/a.ts', 'const a = (x: number) => Math.exp(x);'],
    ['exact', 'src/makers/land/planet-sites/land/ground/a.ts', 'const a = (x: number) => Math.sin(x);'],
    ['exact', 'src/makers/land/planet-sites/living/a.ts', 'const a = (x: number) => Math.tanh(x);'],
    ['exact', 'src/makers/land/terrain/craters-law.ts', 'const a = (x: number) => Math.log10(x);'],
    ['exact', 'src/makers/cosmos/small-bodies/a.ts', 'const a = (x: number) => Math.cbrt(x);'],
    ['exact', 'src/makers/cosmos/galaxy/sim/merger/a.ts', 'const a = (x: number) => Math.acosh(x);'],
    ['exact', 'src/makers/cosmos/galaxy/sim/group.ts', "const a = Math['atanh'];"],
    ['exact', 'src/makers/cosmos/galaxy/physics/a.ts', 'const { pow: a } = Math;'],
    ['exact', 'src/core/physics/light/dust/grain.ts', 'const a = (x: number) => Math.log(x);'],
    ['exact', 'src/core/physics/light/gas/recombination.ts', 'const a = (x: number) => 10 ** x;'],
    ['exact', 'src/makers/life/flora/growth/a.ts', 'const a = (x: number) => Math.sin(x);'],
    ['exact', 'src/makers/life/flora/herbs/a.ts', 'const a = (x: number) => x ** 0.5;'],
    ['exact', 'src/engine/simulate/life/tree/a.ts', 'const a = (x: number) => Math.exp(x);'],
    ['exact', 'src/kinds/land/planet/land/page/a.ts', 'const a = (x: number, y: number) => Math.hypot(x, y);'],
    ['clock', 'src/engine/c.ts', 'const now = Date.now();'],
    ['clock', 'src/engine/d.ts', 'const now = new Date();'],
    ['clock', 'src/engine/clock-call.ts', 'const now = Date();'],
    ['clock', 'src/universe/perf.ts', 'const start = performance.now();'],
    ['clock', 'src/makers/tree/perf.ts', 'const start = globalThis.performance.now();'],
    ['storage', 'src/engine/e.ts', "localStorage.getItem('a');"],
    ['storage', 'src/engine/f.ts', "globalThis.indexedDB.open('a');"],
    ['short', 'src/core/short-const.ts', 'export const a = 1;'],
    ['short', 'src/universe/short-fn.ts', 'export function at(x: number) { return x; }'],
    ['short', 'src/engine/short-type.ts', 'export type V3 = [number, number, number];'],
    ['short', 'src/engine/short-alias.ts', 'const value = 1; export { value as xy };'],
    ['timer', 'src/engine/timer-out.ts', 'setTimeout(() => {}, 10);'],
    ['timer', 'src/session/timer-int.ts', 'window.setInterval(() => {}, 50);'],
    ['suffix', 'src/engine/a.hot.gen.ts', '// Generated by tools/a.mjs'],
    ['gpu', 'src/engine/g.ts', 'export const useDevice = (d: GPUDevice) => d;'],
    ['gpu', 'src/engine/h.ts', 'export const writeOut = (host: any) => host.queue.writeBuffer();'],
    ['gpu-idle', 'src/engine/i.gpu.ts', 'export const idle = 1;'],
    ['worker-idle', 'src/engine/j.worker.ts', 'onmessage = null;'],
    ['worker-import', 'src/engine/k.ts', "import { a } from './w.worker';"],
    ['gen', 'src/engine/l.ts', '// Generated by tools/l.mjs'],
    ['gen', 'src/generated/l.ts', 'export const made = 1;'],
    ['gen-tool', 'src/generated/m.gen.ts', 'export const made = 1;'],
    ['twin', 'src/engine/n.twin.ts', '// The processor side of n.wgsl'],
    ['twin-idle', 'src/engine/o.twin.ts', '// Generated by tools/build/twin.mjs from src/engine/o.wgsl'],
    ['dev', 'src/engine/p.ts', "import { dev } from './q.dev';"],
    ['dev', 'src/engine/r.ts', "export * from './q.dev';"],
    ['frame', 'src/universe/a.ts', "const f = childFrame(root, { id: 'scene', kind: 'galaxy', unitPc: 1 });"],
    ['stage', 'src/session/bare/a.ts', "import type { Stage } from '../universe';"],
    ['thread-count', 'src/engine/threads-read.ts', 'const cores = navigator.hardwareConcurrency;'],
  ])('%s in %s', (rule, file, text) => { expect(rules({ ...there, 'src/engine/q.dev.ts': 'export const dev = 1;', [file]: text })).toEqual([rule]); });

  it('allows emulated dispatch while still catching a graphics dispatch in the same file', () => {
    const file = 'src/engine/probe.dev.ts';
    const emulator = "import { WgslExec as Emulator } from 'wgsl_reflect/wgsl_reflect.module.js';\nnew Emulator().dispatchWorkgroups('probe', 1, {});";
    expect(rules({ [file]: emulator })).toEqual([]);
    expect(found({ [file]: emulator + '\npass.dispatchWorkgroups(1);' }).map(({ rule, line }) => [rule, line])).toEqual([['gpu', 3]]);
    expect(rules({ [file]: emulator.replace('wgsl_reflect/wgsl_reflect.module.js', 'some-other-package') })).toEqual(['gpu']);
    expect(rules({ [file]: emulator.replace('new Emulator()', 'function run(Emulator: Pass) { new Emulator()') + ' }' })).toEqual(['gpu']);
  });

  it('finds two volumes on one hook number, and lets each have its own', () => {
    const jet = "export const jet = { id: 'jet', hookId: 6 };", ring = (n: number) => `export const RING_HOOK = ${n}; export const ring = { hookId: RING_HOOK };`;
    expect(rules({ 'src/kinds/cosmos/jet/part.ts': jet, 'src/kinds/built/ring/part.ts': ring(6) })).toEqual(['hook-twice']);
    expect(rules({ 'src/kinds/cosmos/jet/part.ts': jet, 'src/kinds/built/ring/part.ts': ring(9) })).toEqual([]);
  });

  it('allows named lens stamps and the word plate', () => {
    expect(rules({
      'src/engine/render/camera/lens/splats.ts': 'export const sensorSplats = 1;',
      'src/engine/render/camera/capture/presets.ts': 'export const glassPlate = 1;',
    })).toEqual([]);
  });

  it('a sound worker whose source goes to the page as it is written, and one by its address', () => {
    const own = { 'src/engine/t.worker.ts': 'const x = 1;' };
    expect(rules({ ...own, 'src/engine/s.ts': "spawn('w', () => new Worker(new URL('./t.worker.ts', import.meta.url)), stop); ctx.audioWorklet.addModule(new URL('./t.worker.ts', import.meta.url));" })).toEqual(['worklet']);
    expect(rules({ ...own, 'src/engine/s.ts': "import url from './t.worker?worker&url';" })).toEqual([]);
    expect(rules({ 'src/engine/t.ts': 'const x = 1;', 'src/engine/s.ts': "import url from './t?worker&url';" })).toEqual(['worker']);
  });
  it('a worker by another name, and a worker that looks for a window', () => {
    expect(rules({ 'src/engine/s.ts': "spawn('w', () => new Worker(new URL('./t.ts', import.meta.url)), stop);", 'src/engine/t.ts': 'onmessage = null;' })).toEqual(['worker']);
    expect(rules({ ...there, 'src/engine/w.worker.ts': 'const w = window.innerWidth;' })).toEqual(['worker-window']);
  });
  it.each<[string, string]>([
    ['an array', 'return [a];'], ['an object', 'return { a };'], ['new', 'return new Map();'], ['a closure', 'return () => a;'], ['a spread', 'return f(...a);'],
    ['template text', 'return `n ${a}`;'], ['joined text', "return 'n ' + a;"], ['.map()', 'return a.map(f);'], ['Object.keys', 'return Object.keys(a);'],
    ['an iterator', 'const [x] = a; return x;'], ['a rest', 'const { x, ...rest } = a; return rest;'],
  ])('%s in a frame of a .hot file', (_, body) => { expect(rules({ ...there, 'src/engine/u.hot.ts': `export function frame(a: any, f: any) { ${body} }` })).toContain('hot'); });
  it('a .hot file that calls outside each frame', () => {
    const at = (name: string, from: string) => rules({ ...there, 'src/engine/u.hot.ts': `import { ${name} } from '${from}'; export function frame() { return ${name}(1, 2); }` });
    expect(at('pack', './pack')).toEqual(['hot-import']);
    expect(at('all', '../core/sum')).toEqual(['hot-import']);
    expect(at('sum', '../core/sum')).toEqual([]);
  });
  it('a law written twice, by name, by number and by its note', () => {
    const at = (text: string, shader: string) => rules({ 'src/engine/v.ts': text, 'src/engine/v.wgsl': shader });
    expect(at('export function layerMean(a: number) { return a; }', 'fn layer_mean(a: f32) -> f32 { return a; }')).toEqual(['twice']);
    expect(at('export const REACH_PX = 4;', 'const REACH_PX: f32 = 4.0;')).toEqual(['twice']);
    expect(at('export const REACH_PX = 4;', 'const REACH_PX: f32 = 5.0;')).toEqual([]);
    expect(at('// Twin of the shader.', 'const A = 1;')).toEqual(['twice']);
  });
  it('a .twin reached through a plug card is reached by the page', () => {
    expect(rules({
      'src/app/main.ts': "import '../core/plugs/cards';",
      'src/core/plugs/cards.ts': "export const plugs = import.meta.glob<Plug>('../../**/plug.ts', { eager: true, import: 'default' });",
      'src/session/plug/contract.ts': 'export interface Plug { id: string }',
      'src/engine/o/plug.ts': "import type { Plug } from '../../session/plug/contract';\nexport default { id: 'o', open: () => import('./o.twin') } satisfies Plug;",
      'src/engine/o/o.twin.ts': '// Generated by tools/build/twin.mjs from src/engine/o/o.wgsl\nexport const value = 1;',
    })).toEqual([]);
  });
  it('keeps camera code out of the world while discovering camera cards', () => {
    const camera = {
      'src/engine/render/camera/plug.ts': "export default { id: 'camera' } satisfies Plug;",
      'src/engine/render/camera/pose.ts': 'export const pose = 1;',
    };
    const registry = 'src/core/plugs/cards.ts';
    const discover = "import.meta.glob('../../**/plug.ts', { eager: true, import: 'default' });";
    expect(rules({ ...camera, [registry]: discover })).toEqual([]);
    expect(rules({
      ...camera, [registry]: discover,
      'src/core/physics/plug.ts': "export default { id: 'physics' } satisfies Plug;",
    })).toEqual(['core-physics']);
    expect(rules({ ...camera, [registry]: `${discover}\nimport.meta.glob('../../engine/render/camera/*.ts');` })).toEqual(['world-camera']);
    const direct = found({ ...camera, [registry]: `${discover}\nimport '../../engine/render/camera/plug';` });
    expect(direct.filter(({ rule }) => rule === 'world-camera')).toEqual([
      expect.objectContaining({ file: registry, line: 2, what: 'imports src/engine/render/camera/plug.ts' }),
    ]);
  });
});

describe('a shared file names no system', () => {
  const card = "import type { Plug } from '../../session/plug/contract';\nexport default { id: 'wind', name: 'Wind', ticket: 'w' } satisfies Plug;";
  const plugged: Files = { 'src/session/plug/contract.ts': 'export interface Plug { id: string }', 'src/makers/wind/plug.ts': card, 'src/makers/wind/law.ts': 'export const gust = 1;', 'src/search/field-wind.ts': 'export const windFields = 1;' };
  const said = (files: Files) => found({ ...plugged, ...files }).map(p => [p.rule, p.what]);
  it('a plug passes, though it stands below what it plugs into', () => { expect(said({})).toEqual([]); });
  it('allows an agent to use the shared register even when a plug uses it too', () => {
    const register = {
      'src/session/plug/register.ts': 'export const sayFault = String;',
      'src/makers/wind/plug.ts': "export default { id: 'wind', open: () => Promise.all([import('./law'), import('../../session/plug/register')]) } satisfies Plug;",
    };
    const agent = 'src/ui/agent/serve.dev.ts';
    const useRegister = "import { sayFault } from '../../session/plug/register';";
    expect(said({ ...register, [agent]: useRegister })).toEqual([]);
    expect(said({ ...register, [agent]: `${useRegister}\nimport { gust } from '../../makers/wind/law';` })).toEqual([
      ['plug', 'imports wind/law.ts'],
    ]);
  });
  it('keeps shared face contracts out of the light plug implementation list', () => {
    const files = [
      'src/session/plug/register.ts',
      'src/universe/address/faces.ts',
      'src/engine/render/light/within/plug.ts',
      'src/engine/render/light/within/doctor.ts',
    ];
    const source = Object.fromEntries(files.map(file => [file, readFileSync(file, 'utf8')]));
    expect(found(source).filter(place => place.rule === 'plug')).toEqual([]);
  });
  it.each<[string, string, string]>([
    ['src/session/levels.ts', "import { gust } from '../makers/wind/law';", 'imports wind/law.ts'],
    ['src/session/workers/address.worker.ts', "const w = () => import('../../makers/wind/law');", 'imports wind/law.ts'],
    ['src/session/levels.ts', "const roots = ['wind'];", 'names wind'],
    ['src/session/levels.ts', 'const levels = { wind: 1 };', 'names wind'],
    ['src/search/fields.ts', "import { windFields } from './field-wind';", 'imports search/field-wind.ts'],
    ['src/ui/agent/serve.dev.ts', 'const served = { gusts: () => 1 };', 'has the verb gusts'],
    ['src/ui/verbs.mjs', "const entries = [['gusts', '', 'Say the gusts', 'gusts']];", 'has the verb gusts'],
    ['src/universe/common.ts', 'export const LAWS = { gusts: { usual: 1 } } as const;', 'has the setting gusts'],
    ['src/engine/render/views/debug/views.dev.ts', "export const views = [view('gusts', 'Gusts', 'Show gusts.')];", 'has the view gusts'],
    ['src/ui/a.ts', "import plug from '../makers/wind/plug';", 'imports wind/plug.ts'],
  ])('%s: %s', (file, text, what) => { expect(said({ [file]: text }).filter(([rule]) => rule === 'plug')).toEqual([['plug', what]]); });
  it.each<[string, string]>([
    ['a value import', "import { gust } from './law';\n" + card], ['a side effect', card + "\nconsole.log('a');"], ['no satisfies', "export default { id: 'wind' };"], ['an id that is made', 'export default { id: name } satisfies Plug;'],
  ])('%s in a plug', (_, text) => { expect(new Set(rules({ ...plugged, 'src/makers/wind/plug.ts': text }))).toEqual(new Set(['plug-form'])); });
});

describe('what is allowed passes', () => {
  it.each<[string, string]>([
    ['src/core/a.ts', "import { rng } from './random/rng';"],
    ['src/core/workers/turn.ts', 'export const PI = 3.141592653589793;'],
    ['src/core/physics/dynamics/units.ts', 'export const G = 4.30091e-6, H0 = 0.0677;'],
    ['src/kinds/life/fern/index.ts', "import type { Kind } from '../../../engine/run/things/kind';"],
    ['src/kinds/life/tree/form.ts', "import { tree } from './index';"],
    ['src/kinds/shared/registry/index.ts', "import { tree } from '../../life/tree';"],
    ['src/ui/a.ts', "import { screen } from './drawing/screen'; const now = new Date(), t = performance.now(), s = localStorage;"],
    ['src/ui/picture/download.ts', 'setTimeout(() => {}, 1500);'],
    ['src/engine/a.ts', 'const day = new Date(0); let timer: ReturnType<typeof setTimeout>; // Math.random and Date.now() in a comment'],
    ['src/universe/a.ts', "const f = childFrame(root, { id: keyOf(address), kind: 'galaxy', unitPc: 1 });"],
    ['src/session/a.ts', "import type { Stage } from './universe';"],
    ['src/engine/b.ts', "const said = 'Date.now() performance.now() setTimeout localStorage Math.random()';"],
    ['src/engine/m.gpu.ts', 'export const makePipe = (d: GPUDevice) => d;'],
    ['src/engine/k.ts', "import type { Reply } from './w.worker';"],
    ['src/engine/l.gen.ts', '// Generated by tools/l.mjs'],
    ['src/engine/p.ts', "const q = () => import('./q.dev'); import type { Dev } from './q.dev';"],
    ['src/engine/n.hot.ts', "import { broken } from '../core/result'; const kept = [0]; function makeRows() { return [1].map(x => x); } export class Rows { a = []; constructor() { this.a = []; } frame(i: number) { kept[0] = i; if (i < 0) broken('rows count from nought'); return kept; } }"],
  ])('%s', (file, text) => { expect(rules({ ...there, 'src/engine/q.dev.ts': 'export interface Dev { a: number }', [file]: text })).toEqual([]); });
});

describe('the list only shrinks and triages by reach and mend', () => {
  const clock: Listed = { rule: 'clock', key: 'engine/a.ts: Date.now' };
  it('names a second place of the same text as new, and a mended one', () => {
    expect(against([clock], [clock, clock]).fresh).toEqual([clock]);
    expect(against([clock], [])).toEqual({ fresh: [], mended: [clock] });
  });
  it('keeps a place that moved with its folder', () => {
    const at = (dir: string) => found({ [`src/${dir}/gpu/a.ts`]: 'Date.now();' });
    expect(against(at('engine'), at('kinds/life/tree'))).toEqual({ fresh: [], mended: [] });
  });
  it('triages reachable and unreached entries and distinguishes rename from take apart', () => {
    const tree = new Map(Object.entries({
      'src/app/main.ts': "import { draw } from '../engine/only-gpu'; import { mixed } from '../engine/mixed'; draw(); mixed();",
      'src/engine/only-gpu.ts': 'export const draw = (d?: GPUDevice) => d;',
      'src/engine/mixed.ts': 'export const pure = 1; export const second = 2; export const mixed = (d?: GPUDevice) => d;',
      'src/engine/old-pass.ts': 'export const oldPass = (d?: GPUDevice) => d;',
    }));
    const all = places(tree);
    const list: Listed[] = all.map(({ rule, key }) => ({ rule, key }));
    const report = triageRules(tree, list, all);
    expect(report.totals).toEqual({ total: 3, new: 2, unreached: 1 });
    expect(report.rows.map(r => [r.file, r.reach, r.mend])).toEqual([
      ['src/engine/only-gpu.ts', 'new', 'rename'],
      ['src/engine/mixed.ts', 'new', 'take apart'],
      ['src/engine/old-pass.ts', 'unreached', 'rename'],
    ]);
  });
});
it('every rule says what to do instead', () => { for (const text of Object.values(SAYS)) expect(text.split('. ').length).toBeGreaterThan(1); });

it('finds a source that git ignores', () => {
  const root = mkdtempSync(join(tmpdir(), 'hidden-'));
  execFileSync('git', ['init', '-q', root]);
  for (const folder of ['src/old-stage', 'src/a/target', 'tests', 'tools']) mkdirSync(join(root, folder), { recursive: true });
  writeFileSync(join(root, '.gitignore'), 'old-*/\ntarget/\n');
  for (const file of ['src/old-stage/around.ts', 'src/a/target/b.rs', 'src/seen.ts']) writeFileSync(join(root, file), '');
  expect(hiddenSources(root)).toEqual(['src/old-stage/around.ts']);
  rmSync(root, { recursive: true });
});

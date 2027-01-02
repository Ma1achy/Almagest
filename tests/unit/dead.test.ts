import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { against, reach } from '../../tools/checks/dead/index.mjs';

const run = (sources: Record<string, string>) => reach(new Map(Object.entries({
  'index.html': '<script type="module" src="/src/main.ts"></script>', ...sources,
})));

it('attributes aliases, lazy imports, tests, tools, workers and data to their own roots', () => {
  const found = run({
    'src/main.ts': `
      import {lit as see} from './index';
      import type {Eye} from './shape';
      import * as bands from './bands';
      see(bands.blue);
      new Worker(new URL('./a.worker.ts', import.meta.url));
      import('./lazy').then(({read}) => read());
      import.meta.glob('../data/**/*.json');
      // import './never';
    `,
    'src/index.ts': "export {light as lit, dark} from './camera';",
    'src/camera.ts': 'export function light() {} export function dark() {}',
    'src/bands.ts': 'export const blue = 1, red = 2;',
    'src/shape.ts': 'export interface Eye {}',
    'src/a.worker.ts': "import {star} from './catalogue'; star()",
    'src/catalogue.ts': 'export function star() {}',
    'src/unmade-worker.ts': "import './never';",
    'src/never.ts': '',
    'src/lazy.ts': "export const read = () => new URL('./dust.bin', import.meta.url);",
    'src/dust.bin': '', 'data/lens/a.json': '', 'data/old.bin': '',
    'tests/read.test.ts': "import './helper'; import '../src/only.ts';",
    'src/only.ts': '', 'src/tool.ts': '', 'tools/probe.mjs': "import '../src/tool.ts';",
  });
  const users = (key: string) => found.find(r => r.id.endsWith(key))!.who;
  expect(users('shape.ts')).toEqual(['types']);
  expect(users('catalogue.ts#star')).toEqual(['worker:src/a.worker.ts']);
  expect(users('camera.ts#light')).toEqual(['page']);
  expect(users('dust.bin')).toEqual(['page']);
  expect(users('lens/a.json')).toEqual(['page']);
  expect(users('only.ts')).toEqual(['tests']);
  expect(users('tool.ts')).toEqual(['tools']);
  expect(found.filter(r => r.dead).map(r => r.id)).toEqual([
    'asset data/old.bin', 'export src/bands.ts#red', 'export src/camera.ts#dark',
    'export src/index.ts#dark', 'file src/never.ts', 'worker src/unmade-worker.ts',
  ]);
});

it('reaches a file that adds to a type which is read, and no file that adds to an unread one', () => {
  const found = run({
    'src/main.ts': "import type { Faces } from './faces';",
    'src/faces.ts': 'export interface Faces {}', 'src/unread.ts': 'export interface Other {}',
    'src/sea.ts': "export interface Sea { m: number }\ndeclare module './faces' { interface Faces { sea: Sea } }",
    'src/lost.ts': "declare module './unread' { interface Other { x: number } }",
  });
  const dead = (file: string) => found.find(r => r.id.endsWith(file))!.dead;
  expect(dead('src/sea.ts')).toBe(false);
  expect(dead('src/lost.ts')).toBe(true);
});

it('checks calls and bindings transitively without counting comments or unused functions', () => {
  const found = run({
    'src/main.ts': "import shader from './first.wgsl?raw'; build(shader, 'show');",
    'src/first.wgsl': `// #import ./lib.wgsl
      @compute @workgroup_size(1) fn show() { paint(); }
      fn forgotten() { hidden(); } // hidden()
    `,
    'src/lib.wgsl': `
      @group(0) @binding(0) var<uniform> used: f32;
      @group(0) @binding(1) var<uniform> extra: f32;
      fn paint() { let c = used; }
      fn hidden() { let c = extra; }
    `,
    'src/old.wgsl': 'fn paint() {}',
    'tests/check.ts': "import.meta.glob('../src/**/*.wgsl', {query: '?raw'});",
  });
  expect(found.filter(r => r.dead).map(r => r.id)).toEqual([
    'binding src/lib.wgsl#extra', 'function src/first.wgsl#forgotten',
    'function src/lib.wgsl#hidden', 'function src/old.wgsl#paint', 'shader src/old.wgsl',
  ]);
});

it('does not let defaults, assignments, test reads or a stale waiting list hide an unread setting', () => {
  const found = run({
    'src/main.ts': `interface ObsState { live: boolean; old: number }
      const obs: ObsState = {live: true, old: 0}; obs.old = 1; draw(obs.live);`,
    'tests/obs.ts': 'expect(obs.old);',
  });
  const id = 'setting src/main.ts#ObsState.old';
  expect(against([], found).fresh.map(r => r.id)).toEqual([id]);
  const group = { reason: 'A planned view will select it', items: [id] };
  expect(against([group], found).fresh).toEqual([]);
  expect(against([group], []).mended).toEqual([id]);
  expect(against([{ ...group, reason: '' }], found).errors).toHaveLength(1);
  expect(against([group, group], found).errors).toHaveLength(1);
});

it('traces the measuring page, explicit glob exports and nested workers, including a worker without a suffix', () => {
  const rows = run({
    'src/main.ts': "import W from './paint.ts?worker'; new W(); import.meta.glob('./data/*.ts', { import: 'item' });",
    'src/data/layer.ts': 'export const item = 1, spare = 0;',
    'src/paint.ts': "new Worker(new URL('./b.worker.ts', import.meta.url))",
    'src/b.worker.ts': "import './b';",
    'src/b.ts': '',
    'tools/measure/page.html': '<script src="/@measure/page.ts"></script>',
    'src/app/measure/page.ts': "import type { Info } from './model';",
    'src/app/measure/model.ts': 'export interface Info {}',
  });
  const row = (id: string) => rows.find(r => r.id === id)!;
  expect(row('worker src/paint.ts').launchedBy).toEqual(['page']);
  expect(row('worker src/b.worker.ts').launchedBy).toEqual(['worker:src/paint.ts']);
  expect(row('file src/b.ts').who).toEqual(['worker:src/b.worker.ts']);
  expect(row('file src/app/measure/page.ts').who).toEqual(['tools']);
  expect(row('type src/app/measure/model.ts#Info').who).toEqual(['types']);
  expect(rows.filter(r => r.dead).map(r => r.name)).toEqual(['spare']);
});

it('checks unused GPU entry points and follows the optional flow in an assembled shader', () => {
  const rows = run({
    'src/main.ts': "import a from './march.wgsl?raw'; import b from './flow.wgsl?raw'; build(a + b, 'render');",
    'src/march.wgsl': `@compute @workgroup_size(1) fn render() {
      // #flow flow();
    }
    @compute @workgroup_size(1) fn lost() { uncalled(); }
    fn uncalled() {}`,
    'src/flow.wgsl': '@group(0) @binding(0) var<uniform> rate: f32; fn flow() { let r = rate; }',
  });
  expect(rows.filter(r => r.dead).map(r => r.name)).toEqual(['lost', 'uncalled']);
});

it('respects exclusions, tracks local users and distinguishes an imported worker from a launch', () => {
  const rows = run({
    'src/main.ts': `import './idle.worker'; import.meta.glob(['./pages/*.ts', '!./pages/old.ts']);
      interface PhysicalCameraConfig { speed: number }
      export const local = 2;
      use(local);`,
    'src/idle.worker.ts': '',
    'src/pages/current.ts': '',
    'src/pages/old.ts': '',
  });
  expect(rows.filter(r => r.dead).map(r => r.id)).toEqual([
    'file src/pages/old.ts', 'setting src/main.ts#PhysicalCameraConfig.speed', 'worker src/idle.worker.ts',
  ]);
  expect(rows.find(r => r.name === 'local')?.who).toEqual(['page']);
});

it('follows the address of a sound worker', () => {
  const rows = run({ 'src/main.ts': "import url from './ears.worker?worker&url'; url;", 'src/ears.worker.ts': "import './mix';", 'src/mix.ts': '' });
  expect(rows.filter(r => r.dead)).toEqual([]);
  expect(rows.find(r => r.file === 'src/ears.worker.ts')?.launchedBy).toEqual(['page']);
});

it.each([
  ['src/core/physics/cosmology/index.ts', ['expansion']],
  ['src/makers/cosmos/galaxy/spectrum/spectra.ts', ['VISIBLE_WEIGHTS', 'visualContinuum']],
  ['src/makers/cosmos/galaxy/spectrum/transport.ts', ['VISIBLE_WEIGHTS']],
  ['src/engine/simulate/settlements/life-history.ts', ['LifeWithHistory', 'MineralsWithReserves']],
  ['src/observe/gives.ts', ['LensEvent', 'SkyEvents']],
  ['src/makers/land/weather/index.ts', ['diagnoseSky', 'GAS_CONSTANT_J_MOL_K', 'StormKind']],
  ['src/makers/life/biospheres/index.ts', ['CellSums', 'ConditionsDoor', 'Fuels']],
  ['src/makers/cosmos/interiors/face.ts', ['SOLAR_ORBIT_AU']],
  ['src/universe/births/face.ts', ['grainProfileAt', 'livingMoonsAt', 'DoublePlanetQuery']],
  ['src/makers/built/towns/settlements/builder.ts', ['UNIT', 'area']],
  ['src/journey/ship/record.ts', ['closing']],
  ['src/kinds/life/microscopic/numpy.ts', ['square']],
  ['src/engine/render/deep-field/index.ts', ['drawDeepFieldDebug', 'MATTER_FLAT_COLOUR']],
  ['src/app/measure/bench/scenes.dev.ts', ['CUT_AT', 'RATE', 'find']],
  ['src/makers/life/alien/biochemistry/land.ts', ['GLASS_EPS', 'cross', 'dot', 'mad', 'scale']],
  ['src/makers/built/towns/buildings/boat/boats.ts', ['apparent', 'total', 'wetted', 'smooth']],
  ['src/makers/life/flora/places/place.ts', ['GOLD', 'basis', 'cross', 'dot']],
  ['src/makers/life/fauna/reef/swim.ts', ['done']],
] as const)('keeps redundant exports out of %s', (file, names) => {
  const rows = run({ [file]: readFileSync(file, 'utf8') });
  const retired: readonly string[] = names;
  expect(rows.filter(row => row.file === file && row.name && retired.includes(row.name))).toEqual([]);
});

it('reaches both biome surveys from the study that checks their climates', () => {
  const biomes = 'src/makers/land/terrain/patterns/biomes.ts';
  const study = 'tools/studies/objects/land-kinds/tests/land-kinds.test.ts';
  const rows = run(Object.fromEntries([biomes, study].map(file => [file, readFileSync(file, 'utf8')])));
  for (const name of ['biomeAt', 'farAt']) {
    const row = rows.find(row => row.file === biomes && row.name === name);
    expect(row).toMatchObject({ dead: false, from: [study] });
  }
});

it('requires a worker constructor to be used and follows URLs held in a variable', () => {
  const rows = run({
    'src/main.ts': `import W from './idle.ts?worker';
      const url = new URL('./run.ts', import.meta.url);
      new Worker(url);`,
    'src/idle.ts': "import './old';",
    'src/old.ts': '',
    'src/run.ts': '',
  });
  expect(rows.filter(r => r.dead).map(r => r.id)).toEqual(['file src/old.ts', 'worker src/idle.ts']);
  expect(rows.find(r => r.file === 'src/run.ts')?.launchedBy).toEqual(['page']);
});

it('finds both stages of the bare pipelines and the field survey used by the sky tools', () => {
  const shader = 'src/engine/render/debug-picture/pass.wgsl', survey = 'src/universe/address/field-survey.ts';
  const tools = ['tools/measure/universe/first-sky.ts'];
  const files = [shader, 'src/engine/render/debug-picture/pass.gpu.ts', 'src/engine/render/debug-picture/bare-draws.gpu.ts', 'src/engine/render/debug-picture/draws.ts', 'src/engine/render/debug-picture/code.ts', survey, ...tools];
  const rows = run({
    'src/main.ts': "import './engine/render/debug-picture/pass.gpu';",
    ...Object.fromEntries(files.map(file => [file, readFileSync(file, 'utf8')])),
  });
  const stages = rows.filter(row => row.file === shader && row.kind === 'function' && /Vertex$|Pixel$/.test(row.name!));
  expect(stages).toHaveLength(6);
  for (const row of stages) expect(row.who, row.name).toContain('page');
  for (const name of ['FIELD_AXIS', 'FIELD_HALF_RAD', 'FIELD_SEARCH_R']) {
    const field = rows.find(row => row.file === survey && row.name === name)!;
    expect(field.from).toEqual(tools);
  }
});

it('resolves a Rust path inside its inline module without reaching a namesake at the root', () => {
  const found = run({
    'src/kind/Cargo.toml': '',
    'src/kind/src/lib.rs': 'pub mod craft { #[path = "lift/bag.rs"] pub mod bag; }',
    'src/kind/src/craft/lift/bag.rs': '',
    'src/kind/src/lift/bag.rs': '',
    'src/kind/src/craft/bag.rs': '',
  });
  expect(found.filter(r => r.id.endsWith('bag.rs') && !r.dead).map(r => r.id)).toEqual([
    'file src/kind/src/craft/lift/bag.rs',
  ]);
});

it('follows camelCase WGSL calls inside an interpolated template shader and still catches unused ones', () => {
  const rows = run({
    'src/main.ts': "import { code } from './sheet'; code(8);",
    'src/compose.ts': "import helpers from './helpers.wgsl?raw'; export const base = () => helpers;",
    'src/sheet.ts': "import { base } from './compose'; export const code = (n: number) => `${base()}\n@compute @workgroup_size(1) fn main() { if (n >= ${n}u) { return; } let x = usedHelper(); }`;",
    'src/helpers.wgsl': 'fn usedHelper() -> f32 { return innerPart(); }\nfn innerPart() -> f32 { return 1.0; }\nfn unusedHelper() -> f32 { return 0.0; }',
  });
  expect(rows.filter(r => r.dead).map(r => r.id)).toEqual(['function src/helpers.wgsl#unusedHelper']);
});

it('follows a WGSL function named whole in a record and leaves a namesake or a part of a sentence alone', () => {
  const rows = run({
    'src/main.ts': "import './compose'; import { FAMILY } from './family'; console.log(FAMILY.weather, FAMILY.says, FAMILY.twice);",
    'src/compose.ts': "import pattern from './pattern.wgsl?raw'; import other from './other.wgsl?raw'; console.log(pattern, other);",
    'src/family.ts': "export const FAMILY = { weather: 'coatWeather', says: 'told of onlyTold', twice: 'sharedName' };",
    'src/pattern.wgsl': 'fn coatWeather() {}\nfn onlyTold() {}\nfn sharedName() {}',
    'src/other.wgsl': 'fn sharedName() {}',
  });
  expect(rows.filter(r => r.dead).map(r => r.id)).toEqual([
    'function src/other.wgsl#sharedName', 'function src/pattern.wgsl#onlyTold', 'function src/pattern.wgsl#sharedName',
  ]);
});

it('reaches pose and matter functions and their shared callees for a drawnKind while catching unused helpers', () => {
  const rows = run({
    'src/main.ts': "import { fern } from './fern'; console.log(fern);",
    'src/kind.ts': 'export const drawnKind = (x: unknown) => x;',
    'src/fern.ts': "import { drawnKind } from './kind'; import shared from './flora.wgsl?raw'; import draw from './draw.wgsl?raw'; export const fern = drawnKind(shared + draw);",
    'src/flora.wgsl': 'fn flora_corner() -> f32 { return 1.0; }\nfn flora_unused() -> f32 { return 0.0; }',
    'src/draw.wgsl': 'fn fern_pose() -> f32 { return flora_corner(); }\nfn fern_matter() -> f32 { return fern_helper(); }\nfn fern_helper() -> f32 { return 2.0; }\nfn fern_unused() -> f32 { return 0.0; }',
  });
  expect(rows.filter(r => r.dead).map(r => r.id)).toEqual([
    'function src/draw.wgsl#fern_unused',
    'function src/flora.wgsl#flora_unused',
  ]);
  for (const id of [
    'function src/draw.wgsl#fern_pose',
    'function src/draw.wgsl#fern_matter',
    'function src/draw.wgsl#fern_helper',
    'function src/flora.wgsl#flora_corner',
  ]) expect(rows.find(r => r.id === id)?.who, id).toEqual(['page']);
});

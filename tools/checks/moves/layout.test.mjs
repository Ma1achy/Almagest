import { afterEach, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { designNames, layoutFaults } from './folders.mjs';
import { layout } from './layout.mjs';

let root;
const at = name => join(root, name);
const read = name => readFileSync(at(name), 'utf8');
function plant(rows, files) {
  root = mkdtempSync(join(tmpdir(), 'layout-'));
  for (const [name, text] of Object.entries({ ...files, 'tools/checks/moves/layout.tsv': rows.map(pair => pair.join('\t')).join('\n') })) {
    mkdirSync(dirname(at(name)), { recursive: true });
    writeFileSync(at(name), text);
  }
}
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = undefined;
});

it('previews without writing and follows imports, addresses and checks through one move', () => {
  const page = `import type { View } from '../core/view';
export * from '@engine/core/view';
type T = import("../core/view.js").View;
const lazy = import('../core/view');
import raw from './map.wgsl?raw';
import run from './map.worker?worker&url';
new Worker(new URL('./map.worker.ts', import.meta.url));
const files = import.meta.glob<string>(['./*.wgsl', '!./skip.wgsl'], {query:'?raw'});
`;
  plant([
    ['src/ui/map.ts', 'src/ui/map/page.ts'],
    ['src/ui/map.worker.ts', 'src/ui/map/draw.worker.ts'],
    ['src/ui/map.wgsl', 'src/ui/map/draw.wgsl'],
    ['src/core/view.ts', 'src/core/eye/pose.ts'],
    ['src/core/colour.wgsl', 'src/core/light/colour.wgsl'],
    ['tools/tool.mjs', 'tools/view/tool.mjs'],
    ['tests/view.test.ts', 'tests/map/view.test.ts'],
  ], {
    'src/ui/map.ts': page, 'src/ui/map.worker.ts': "import './map';",
    'src/ui/map.wgsl': '// #import ../core/colour.wgsl\n', 'src/core/colour.wgsl': '', 'src/ui/skip.wgsl': '',
    'src/core/view.ts': 'export interface View {}',
    'index.html': '<script src="/src/ui/map.ts"></script>',
    'tools/tool.mjs': "const root = new URL('..', import.meta.url);",
    'tests/view.test.ts': "readFileSync(new URL('../src/ui/map.ts', import.meta.url));",
    'vite.config.ts': "import './tools/tool.mjs';",
    'tools/promises.json': '[{"file":"src/ui/map.ts","text":"call()"}]',
    'tools/dead.json': '[{"items":["file src/ui/map.ts"]}]',
    'tools/slop.json': '{"ui/map.ts":{"unsafe-type":3}}',
    'tools/rules.json': '[{"rule":"layer","key":"ui/map.ts: imports core/view.ts"}]',
    'package.json': '{"scripts":{"show":"node tools/tool.mjs --all"}}',
  });
  expect(layout(root)).toMatchObject({ ok: true, value: { moves: 7, written: false } });
  expect(read('src/ui/map.ts')).toBe(page);
  expect(existsSync(at('src/ui/map'))).toBe(false);
  expect(layout(root, true)).toMatchObject({ ok: true, value: { written: true } });
  const code = read('src/ui/map/page.ts');
  for (const name of ["from '../../core/eye/pose'", "from '@engine/core/eye/pose'", 'import("../../core/eye/pose.js")',
    "import('../../core/eye/pose')", "'./draw.wgsl?raw'", "'./draw.worker?worker&url'", "new URL('./draw.worker.ts'"]) expect(code).toContain(name);
  expect(code).toContain('draw.wgsl');
  expect(code).toContain('!../skip.wgsl');
  expect(read('src/ui/map/draw.wgsl')).toBe('// #import ../../core/light/colour.wgsl\n');
  expect(read('src/ui/map/draw.worker.ts')).toBe("import './page';");
  expect(read('index.html')).toContain('/src/ui/map/page.ts');
  expect(read('tests/map/view.test.ts')).toContain('../../src/ui/map/page.ts');
  expect(read('tools/view/tool.mjs')).toContain("new URL('../..'");
  expect(read('vite.config.ts')).toContain('./tools/view/tool.mjs');
  for (const name of ['promises', 'dead']) expect(read('tools/' + name + '.json')).toContain('src/ui/map/page.ts');
  expect(JSON.parse(read('tools/slop.json'))).toEqual({ 'map/page.ts': { 'unsafe-type': 3 } });
  expect(JSON.parse(read('tools/rules.json'))[0].key).toBe('map/page.ts: imports eye/pose.ts');
  expect(read('package.json')).toContain('node tools/view/tool.mjs --all');
  expect(existsSync(at('src/ui/map.ts'))).toBe(false);
});

it.each([
  ['missing', [['src/core/missing.ts', 'src/core/new.ts']]],
  ['wrong case', [['src/core/A.ts', 'src/core/new.ts']]],
  ['duplicate', [['src/core/a.ts', 'src/core/new.ts'], ['src/core/a.ts', 'src/core/other.ts']]],
  ['two sources', [['src/core/a.ts', 'src/core/new.ts'], ['src/core/b.ts', 'src/core/new.ts']]],
  ['two cases', [['src/core/a.ts', 'src/core/New.ts'], ['src/core/b.ts', 'src/core/new.ts']]],
  ['occupied', [['src/core/a.ts', 'src/core/b.ts']]],
  ['occupied in another case', [['src/core/a.ts', 'src/core/B.ts']]],
  ['outside', [['src/core/a.ts', 'src/../outside.ts']]],
  ['file as folder', [['src/core/a.ts', 'src/core/b.ts/c.ts']]],
  ['suffix', [['src/core/a.ts', 'src/core/a.hot.ts']]],
])('refuses %s before writing', (_why, rows) => {
  plant(rows, { 'src/core/a.ts': 'a', 'src/core/b.ts': 'b' });
  expect(layout(root, true)).toMatchObject({ ok: false, error: { kind: 'table' } });
  expect(read('src/core/a.ts') + read('src/core/b.ts')).toBe('ab');
});

it('keeps destinations inside the tree even through links', () => {
  plant([['src/core/a.ts', 'src/core/link/b.ts']], { 'src/core/a.ts': 'a' });
  symlinkSync(at('src/core'), at('src/core/link'));
  expect(layout(root, true)).toMatchObject({ ok: false, error: { kind: 'table' } });
  expect(existsSync(at('src/core/b.ts'))).toBe(false);
});

it.each(["import './b'", "export type { B } from './b'", "type X = import('./b').X",
  "import('@engine/core/b')", "new URL('./b.ts', import.meta.url)", "import.meta.glob('./*.ts')"])('catches a new upward dependency in %s', code => {
  plant([['src/core/b.ts', 'src/ui/b.ts']], { 'src/core/a.ts': code, 'src/core/b.ts': '' });
  expect(layout(root, true)).toMatchObject({ ok: false, error: { kind: 'reference' } });
  expect(read('src/core/a.ts')).toBe(code);
});

it('checks shader imports and permits existing upward edges', () => {
  plant([['src/core/b.wgsl', 'src/ui/b.wgsl']], { 'src/core/a.wgsl': '// #import b.wgsl', 'src/core/b.wgsl': '' });
  expect(layout(root)).toMatchObject({ ok: false, error: { kind: 'reference' } });
  writeFileSync(at('tools/checks/moves/layout.tsv'), 'src/core/b.wgsl\tsrc/core/light/b.wgsl');
  writeFileSync(at('src/core/b.wgsl'), '// #import ../ui/c.wgsl');
  mkdirSync(at('src/ui'));
  writeFileSync(at('src/ui/c.wgsl'), '');
  expect(layout(root, true).ok).toBe(true);
  expect(read('src/core/light/b.wgsl')).toBe('// #import ../../ui/c.wgsl');
});

it('swaps names, preserves binary data and handles a case-only rename', () => {
  plant([['src/core/a.ts', 'src/core/b.ts'], ['src/core/b.ts', 'src/core/a.ts'], ['src/core/x.bin', 'src/core/X.bin']],
    { 'src/core/a.ts': "import './b';", 'src/core/b.ts': 'b', 'src/core/x.bin': Buffer.from([255, 0, 23]) });
  expect(layout(root, true).ok).toBe(true);
  expect(read('src/core/b.ts')).toBe("import './a';");
  expect(read('src/core/a.ts')).toBe('b');
  expect([...readFileSync(at('src/core/X.bin'))]).toEqual([255, 0, 23]);
});

it('resolves a sibling file with the same stem as the destination folder', () => {
  plant([['src/engine/light-pass.ts', 'src/engine/light/pass.ts']], {
    'src/engine/light.ts': 'export const light = 1;',
    'src/engine/light-pass.ts': "import { light } from './light';",
  });
  expect(layout(root, true).ok).toBe(true);
  expect(read('src/engine/light/pass.ts')).toContain("from '../light'");
});

it('keeps checks and embedded programs pointed at the files they name', () => {
  plant([
    ['src/app/bare-note.ts', 'src/app/title.ts'],
    ['src/core/view.ts', 'src/core/eye/view.ts'],
    ['src/app/bare-demo.ts', 'src/app/main.ts'],
    ['src/engine/shaders/pins.wgsl', 'src/engine/flat/pass.wgsl'],
    ['src/engine/shaders/marks.wgsl', 'src/engine/marks/draw.wgsl'],
  ], {
    'src/app/bare-note.ts': '', 'src/app/bare-demo.ts': '', 'src/core/view.ts': '',
    'src/engine/shaders/pins.wgsl': '', 'src/engine/shaders/marks.wgsl': '',
    'tools/embed.mjs': "bundle(\"import './src/app/bare-demo.ts'\"); const title = /src\\/app\\/bare-note\\.ts$/; const ok = /^src\\/engine\\/shaders\\/(pins|marks)\\.wgsl$/;",
    'tests/test.ts': "const file = join(root, 'src', 'app', 'bare-demo.ts'); const pair = ['src/app/bare-demo.ts', \"import '../core/view'\"];",
    'tools/read.py': "open('../src/app/bare-demo.ts')",
  });
  expect(layout(root, true).ok).toBe(true);
  const embedded = read('tools/embed.mjs');
  expect(embedded).toContain("import './src/app/main.ts'");
  expect(embedded).toContain('src\\/app\\/title\\.ts$');
  expect(embedded).toContain('src\\/engine\\/flat\\/pass\\.wgsl|src\\/engine\\/marks\\/draw\\.wgsl');
  expect(read('tests/test.ts')).toContain('join(root, "src/app/main.ts")');
  expect(read('tests/test.ts')).toContain("import '../core/eye/view'");
  expect(read('tools/read.py')).toContain('../src/app/main.ts');
});

it('keeps glob membership and shader lookup keys when a folder splits', () => {
  plant([
    ['src/engine/shaders/a.wgsl', 'src/engine/marks/pass.wgsl'],
    ['src/engine/shaders/b.wgsl', 'src/engine/light/fall.wgsl'],
  ], {
    'src/engine/shaders/a.wgsl': '// #import ./b.wgsl',
    'src/engine/shaders/b.wgsl': '',
    'src/engine/draw.ts': "import a from './shaders/a.wgsl?raw'; import b from './shaders/b.wgsl?raw'; resolveWgslModule('a.wgsl', {'a.wgsl': a, 'b.wgsl': b});",
    'src/engine/other.wgsl': '',
    'src/engine/view.ts': "import.meta.glob('./shaders/*.wgsl');",
  });
  expect(layout(root, true).ok).toBe(true);
  expect(read('src/engine/view.ts')).toBe('import.meta.glob(["./marks/pass.wgsl","./light/fall.wgsl"]);');
  expect(read('src/engine/draw.ts')).toContain("resolveWgslModule('engine/marks/pass.wgsl', {'engine/marks/pass.wgsl': a, 'engine/light/fall.wgsl': b})");
  expect(read('src/engine/marks/pass.wgsl')).toBe('// #import ../light/fall.wgsl');
});

it('moves Cargo workspace paths without changing package names', () => {
  plant([['src/makers/body/animals-2/Cargo.toml', 'src/makers/body/posed/Cargo.toml']], {
    'src/makers/body/Cargo.toml': '[dependencies]\nanimals-2 = { path = "animals-2" }\n[workspace]\nexclude = ["animals-2"]',
    'src/makers/body/animals-2/Cargo.toml': '[package]\nname = "animals-2"',
  });
  expect(layout(root, true).ok).toBe(true);
  expect(read('src/makers/body/Cargo.toml')).toContain('animals-2 = { path = "posed" }');
  expect(read('src/makers/body/Cargo.toml')).toContain('exclude = ["posed"]');
  expect(read('src/makers/body/posed/Cargo.toml')).toContain('name = "animals-2"');
});

it.each([
  ['tools/chart.py', 'tools/checks/chart.py'],
  ['tools/capture.py', 'tools/flight.py'],
])('rejects a move of %s that loses or shadows a Python import', (from, to) => {
  plant([[from, to]], {
    'tools/chart.py': 'from catalog import rows', 'tools/catalog.py': '',
    'tools/capture.py': 'import light, flight as F',
  });
  expect(layout(root, true)).toMatchObject({ ok: false, error: { kind: 'reference' } });
  expect(existsSync(at(from))).toBe(true);
});

it('moves the planner’s imports while preserving the original names in its examples', () => {
  const example = "const files = { 'tools/promises.json': '[]' };";
  const rules = 'tools/checks/moves/folders.mjs', fixed = 'src/kinds/shared/template/template.wgsl';
  plant([['tools/promises.json', 'tools/rules/promises.json'], ['tools/helper.mjs', 'tools/rules/helper.mjs']], {
    'tools/promises.json': '[]', 'tools/helper.mjs': '',
    'tools/checks/moves/layout.test.mjs': "import '../../helper.mjs';\n" + example,
    [rules]: readFileSync(rules, 'utf8'), [fixed]: '',
  });
  expect(layout(root, true).ok).toBe(true);
  expect(read('tools/checks/moves/layout.test.mjs')).toBe("import '../../rules/helper.mjs';\n" + example);
  writeFileSync(at('tools/checks/moves/layout.tsv'), fixed + '\tsrc/kinds/shared/template/draw.wgsl');
  expect(layout(root)).toMatchObject({ ok: false, error: { kind: 'reference', message: expect.stringContaining(fixed) } });
});

it('keeps the order of composed shader names and updates the host template', () => {
  const gpu = 'tools/studies/objects/disc-volume/gpu/';
  plant([[gpu + 'disc-march.wgsl', gpu + 'march.wgsl'], [gpu + 'disc-fill.wgsl', gpu + 'fill.wgsl']], {
    [gpu + 'disc-fill.wgsl']: '', [gpu + 'disc-march.wgsl']: '',
    [gpu + 'bench.mjs']: "get(`disc-${n}.wgsl`); get('disc-fill.wgsl');",
    'tests/names.ts': "['disc-march', 'disc-fill'].map(n => `" + gpu + "${n}.wgsl`)",
  });
  expect(layout(root, true).ok).toBe(true);
  expect(read(gpu + 'bench.mjs')).toBe("get(`${n}.wgsl`); get('fill.wgsl');");
  expect(read('tests/names.ts')).toBe(JSON.stringify([gpu + 'march.wgsl', gpu + 'fill.wgsl']));
});

it('preserves full and short allowances, and the files covered by stage rules', () => {
  plant([['src/app/bare-fly.ts', 'src/app/flight/fly.ts'], ['src/session/sample-system.ts', 'src/session/stars/system.ts']], {
    'src/app/bare-fly.ts': '', 'src/app/boot.ts': '', 'src/session/sample-system.ts': '',
    'tools/slop.json': '{"src/app/bare-fly.ts":{"unsafe-type":1},"session/sample-system.ts":{"repeated":2}}',
    'docs/gpu-work.json': '[{"file":"src/app/bare-fly.ts"}]',
    'tools/checks/rules.mjs': 'const NEW = /^src\\/app\\/bare[\\w.-]*\\.ts$/;\nconst STAGE = { has: file => /^src\\/session\\/sample-system\\.ts$/.test(file) };',
  });
  expect(layout(root, true).ok).toBe(true);
  expect(JSON.parse(read('tools/slop.json'))).toEqual({ 'src/app/flight/fly.ts': { 'unsafe-type': 1 }, 'stars/system.ts': { repeated: 2 } });
  expect(JSON.parse(read('docs/gpu-work.json'))[0].file).toBe('src/app/flight/fly.ts');
  const [current, stage] = read('tools/checks/rules.mjs').split('\n').map(line => new RegExp(line.slice(line.indexOf('/') + 1, line.lastIndexOf('/'))));
  expect(current.test('src/app/flight/fly.ts')).toBe(true);
  expect(current.test('src/app/boot.ts')).toBe(false);
  expect(stage.test('src/session/stars/system.ts')).toBe(true);
});

it('keeps literal design filenames tied to the keys read by Rust', () => {
  for (const path of designNames) {
    const [home, file] = path.split('/records/');
    const reader = readFileSync(join(home, 'rust/src/files.rs'), 'utf8');
    const key = file.endsWith('.cast') ? basename(file) : join(file.split('/')[0], basename(file));
    expect(reader.split('\n').some(line => line.includes('"' + key + '"') && line.includes('include_str!("../../records/' + file + '")'))).toBe(true);
    expect(layoutFaults([join(dirname(path), 'old-copy.json')], new Map(), () => '')).toContainEqual(expect.stringContaining('Name the subject'));
  }
});

it('leaves the inside of each crate to Rust, including folders of more than twelve files', () => {
  const files = ['src/makers/ocean/Cargo.toml', ...Array.from({ length: 13 }, (_, i) => 'src/makers/ocean/examples/test-' + i + '.rs')];
  expect(layoutFaults(files, new Map())).toEqual([]);
  plant([[files[1], 'src/makers/ocean/examples/case/main.rs']], Object.fromEntries(files.map(file => [file, ''])));
  expect(layout(root, true)).toMatchObject({ ok: false, error: { kind: 'table', message: expect.stringContaining('whole crate') } });
});

it('moves TypeScript and shaders within a crate that Rust does not read', () => {
  const from = 'src/makers/ocean/torch.ts', to = 'src/makers/ocean/emission/torch.ts';
  plant([[from, to]], { 'src/makers/ocean/Cargo.toml': '', [from]: 'export const W = 1;', 'src/makers/pier.ts': "import { W } from './ocean/torch';" });
  expect(layout(root, true)).toMatchObject({ ok: true });
  expect(readFileSync(join(root, 'src/makers/pier.ts'), 'utf8')).toBe("import { W } from './ocean/emission/torch';");
});

it('rejects a crowded shader folder and repeated prefixes', () => {
  const dir = 'src/kinds/land/planet/shaders';
  const files = [...Array.from({ length: 10 }, (_, i) => 'sun' + i + '.wgsl'), 'sea-tides.wgsl', 'sea-light.wgsl', 'sea-foam.wgsl'].map(name => join(dir, name));
  expect(layoutFaults(files, new Map())).toEqual(expect.arrayContaining([
    expect.stringContaining('twelve files'), expect.stringContaining('under ' + dir + '/sea'),
  ]));
});

it('keeps the engine root clear and the session files with their subjects', () => {
  expect(readdirSync('src/engine', { withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.name)).toEqual([]);
  expect(existsSync('src/session/bare')).toBe(false);
});

function againstLayout(known, found) {
  const left = new Set(known), fresh = [];
  for (const fault of found) {
    if (left.has(fault)) left.delete(fault);
    else fresh.push(fault);
  }
  return { fresh: fresh.sort(), mended: [...left].sort() };
}

it('lets a whole name stand under its group and still refuses a repeated prefix', () => {
  const found = path => layoutFaults([path], new Map()).filter(fault => fault.startsWith('Drop the repeated'));
  expect(found('src/makers/life/star-life/plug.ts')).toEqual([]);
  expect(found('src/makers/life/life-cells/plug.ts')).toHaveLength(1);
  expect(found('src/makers/life/star-life/life/life-cells.ts')).toHaveLength(1);

  const cases = Array.from({ length: 12 }, (_, i) => `tests/unit/land/parts/old/old-${i}.test.ts`);
  const files = ['src/land/hill.ts', 'tests/unit/land/hill.test.mjs', ...cases];
  const moved = new Map([['tests/unit/land/hill.test.mjs', 'tests/unit/land/parts/hill.test.mjs']]);
  expect(layoutFaults(files, moved, file => {
    expect(files).toContain(file);
    return 'hill();\r\n'.repeat(15);
  })).toEqual([]);
  expect(layoutFaults([...files, 'tests/unit/land/parts/old/old-12.test.ts'], moved, () => 'hill();'))
    .toEqual(['Split by subject to keep at most twelve files in tests/unit/land/parts/old']);
});

it('counts twelve files of a subject, and not the two cards of its system', () => {
  const sea = [...Array.from({ length: 12 }, (_, i) => `src/makers/land/sea/part-${i}.ts`), 'src/makers/land/sea/plug.ts', 'src/makers/land/sea/gives.ts'];
  const crowded = files => layoutFaults(files, new Map()).filter(fault => fault.includes('at most twelve'));
  expect(crowded(sea)).toEqual([]);
  expect(crowded([...sea, 'src/makers/land/sea/verb.ts'])).toEqual(['Split by subject to keep at most twelve files in src/makers/land/sea']);
});

it('checks the table together with every file that stays put', () => {
  const files = ['src', 'tests/unit', 'tools'].flatMap(dir => readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && (dir !== 'tools' || entry.parentPath.split('/').includes('parts')))
    .map(entry => join(entry.parentPath, entry.name)));
  const rows = readFileSync('tools/checks/moves/layout.tsv', 'utf8').trimEnd().split('\n').map(line => line.split('\t'));
  const known = JSON.parse(readFileSync('tools/checks/moves/layout-known.json', 'utf8'));
  const faults = layoutFaults(files, new Map(rows), file => readFileSync(file, 'utf8'));
  expect(againstLayout(known, faults)).toEqual({ fresh: [], mended: [] });
});

it('catches new layout faults and requires resolved ones to come off the known list', () => {
  const known = ['Split by subject to keep at most twelve files in src/core'];
  expect(againstLayout(known, [...known, 'Split by subject to keep at most twelve files in src/ui'])).toEqual({
    fresh: ['Split by subject to keep at most twelve files in src/ui'],
    mended: [],
  });
  expect(againstLayout(known, [])).toEqual({ fresh: [], mended: known });
});

it('catches crowded folders, misleading names, lost discovery and misplaced tests', () => {
  const files = ['src/land/planet-land.ts', 'src/app/bare-canvas.ts', 'src/ui/map-a.ts', 'src/ui/map-b.ts', 'src/ui/map-c.ts',
    'src/session/plug.ts', 'tests/unit/absent/example.test.ts', ...Array.from({ length: 13 }, (_, i) => `src/core/f${i}.ts`)];
  const moves = new Map([['src/session/plug.ts', 'src/session/card.ts'], ['tests/fixtures/a.json', 'tests/unit/a.json']]);
  moves.set('src/kinds/shared/template/template.wgsl', 'src/kinds/shared/template/draw.wgsl');
  expect(layoutFaults(files, moves)).toEqual(expect.arrayContaining([
    expect.stringContaining('repeated folder'), expect.stringContaining('stage'), expect.stringContaining('src/ui/map'),
    expect.stringContaining('twelve files'), expect.stringContaining('discovery'), expect.stringContaining('Mirror'),
    expect.stringContaining('fixtures'), expect.stringContaining('exact path'),
  ]));

  const root = 'tests/unit/land/parts';
  const check = path => layoutFaults(['src/land/hill.ts', path], new Map(), () => 'hill();');
  expect(check('tests/unit/land/hills/parts/high/near.test.ts')).toEqual(['Mirror the source folder in tests/unit: tests/unit/land/hills']);
  expect(check('tests/unit/old/old-places/parts/hill.test.ts')).toEqual(expect.arrayContaining([
    expect.stringContaining('stage'), expect.stringContaining('repeated folder'),
  ]));
  for (const dir of ['src/land', 'tools/checks'])
    expect(check(dir + '/parts/hill.test.ts')).toEqual([expect.stringContaining('only in tests/unit')]);
  for (const name of ['body.ts', 'deep/body.mjs', 'hill.test.js', 'data.json'])
    expect(check(join(root, name))).toEqual([expect.stringContaining('*.test.ts or *.test.mjs')]);
  for (const end of ['', '\n']) {
    const body = 'hill();\n'.repeat(15) + 'hill();' + end;
    expect(layoutFaults(['src/land/hill.ts', root + '/high/near.test.ts'], new Map(), () => body))
      .toEqual([expect.stringContaining('15 lines')]);
  }
});


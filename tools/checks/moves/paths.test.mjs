import { afterEach, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { layout } from './layout.mjs';

let root;
const read = path => readFileSync(join(root, path), 'utf8');
function move(rows, files) {
  root = mkdtempSync(join(tmpdir(), 'paths-'));
  for (const [file, body] of Object.entries({ ...files, 'tools/checks/moves/layout.tsv': rows.map(row => row.join('\t')).join('\n') })) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), body);
  }
  return layout(root, true);
}
afterEach(() => rmSync(root, { recursive: true, force: true }));

it('keeps the cast family when only a group within it moves', () => {
  const family = 'src/makers/life/fauna/cast/records/posed-animals';
  const reader = 'tools/build/fauna/casts.mjs';
  const text = "const source = 'posed-animals/casts/';";
  const cast = family + '/casts/wolf.cast';
  expect(move([[cast, family + '/casts/pack/wolf.cast']], {
    [reader]: text, [cast]: '', [family + '/poses/run.pose']: '',
  }).ok).toBe(true);
  expect(read(reader)).toBe(text);
});

it('keeps directory slashes, helper arguments and fixture URLs based at their own folder', () => {
  const before = [
    'const src = new URL("../../src/", import.meta.url);',
    'const read = n => new URL(`../../src/maps/${n}.bin`, import.meta.url);',
    'read("a"); read("b");',
    'const test = n => new URL("../" + n, import.meta.url); test("fixtures/value.txt");',
    'const out = f => join(root, "src", "maps", f); out("a.bin");',
  ].join('\n');
  const result = move([['tests/unit/run.ts', 'tests/unit/maps/run.ts'], ['src/maps/a.bin', 'src/maps/detail/day.bin']], {
    'src/maps/a.bin': '', 'src/maps/b.bin': '', 'tests/unit/run.ts': before, 'tests/fixtures/value.txt': '',
  });
  expect(result.ok).toBe(true);
  const code = read('tests/unit/maps/run.ts');
  expect(code).toContain('new URL("../../../src/"');
  expect(code).toContain('`../../../src/maps/${n}.bin`');
  expect(code).toContain('read("detail/day"); read("b")');
  expect(code).toContain('"../../" + n');
  expect(code).toContain('out("detail/day.bin")');
});

it.each([
  ['tools/read.mjs', 'const file = choose();\nread(join("src", file));'],
  ['tools/load.mjs', 'const file = choose();\nnew URL(file, import.meta.url);'],
  ['tools/paths.json', '{\n "src\\/maps\\/a.bin": 1\n}'],
  ['tools/check.mjs', 'const read = n => new URL(`../src/maps/${n}.bin`, import.meta.url);\nread(choose());'],
  ['tools/make.mjs', 'const root = import.meta.dirname;\nwriteFileSync(join(root, "src/maps", name), bytes);'],
  ['tools/check.mjs', 'const path =\n  new URL("../src/maps/\\x61.bin", import.meta.url);'],
  ['tools/read.mjs', 'const base = new URL("../src/maps/", import.meta.url);\nreaddirSync(base);'],
  ['tools/read.mjs', 'const base = join(root, "src", "maps");\nreaddirSync(base);'],
  ['tools/look/load.mjs', 'const dir = "src/maps";\nconst all = readdirSync(dir);'],
  ['tsconfig.json', '{\n "include": ["src/maps/*.bin"]\n}'],
])('refuses a split with an unsafe reference at %s:2', (file, body) => {
  const result = move([['src/maps/a.bin', 'src/maps/detail/day.bin']], { 'src/maps/a.bin': 'a', 'src/maps/b.bin': 'b', [file]: body });
  expect(result).toMatchObject({ ok: false, error: { kind: 'reference', message: expect.stringContaining(file + ':2') } });
  expect(read('src/maps/a.bin')).toBe('a');
});

it('follows output files, generated imports, config paths, actions, worker suffixes and keys', () => {
  const output = 'src/maps/table.gen.ts', worker = 'src/maps/pack.worker.ts';
  const result = move([[output, 'src/maps/land/table.gen.ts'], [worker, 'src/maps/jobs/draw.worker.ts'],
    ['src/maps/model.ts', 'src/maps/record.ts'], ['src/maps/tint.wgsl', 'src/maps/land/shade.wgsl']], {
    [output]: 'import "./model";', [worker]: '', 'src/maps/model.ts': '', 'src/maps/tint.wgsl': '',
    'tools/generate-instruments.mjs': 'table("src/maps/table.gen.ts", `import "./model";`);',
    'tools/objects/universe/build-kernels.mjs': 'writeFileSync(join(here, "../../../src/maps/table.gen.ts"), text);',
    'tools/cli/twin/page.mjs': 'const list = [["/pack.worker.ts", "src/maps/pack.worker.ts"]];',
    'tools/checks/wgsl/known.json': '{"maps/tint.wgsl":"test"}',
    'tools/example.json': '{"src/maps/model.ts":"test"}',
    'tsconfig.json': '{"files":["./src/maps/model.ts"]}',
    'vite.config.ts': 'resolve(root, "src", "maps", "model.ts");',
    '.github/workflows/check.yml': 'run: check ./src/maps/model.ts',
  });
  expect(result.ok).toBe(true);
  expect(read('tools/generate-instruments.mjs')).toBe('table("src/maps/land/table.gen.ts", `import "../record";`);');
  expect(read('tools/objects/universe/build-kernels.mjs')).toContain('../../../src/maps/land/table.gen.ts');
  expect(read('tools/cli/twin/page.mjs')).toContain('["/draw.worker.ts", "src/maps/jobs/draw.worker.ts"]');
  expect(JSON.parse(read('tools/checks/wgsl/known.json'))).toEqual({ 'maps/land/shade.wgsl': 'test' });
  for (const path of ['tools/example.json', 'tsconfig.json', 'vite.config.ts', '.github/workflows/check.yml'])
    expect(read(path)).toContain('src/maps/record.ts');
});

it('keeps crate build destinations relative to the directory the script entered', () => {
  const script = 'cd "$(dirname "$0")/../src/maps/core"\ncp "$OUT/release/maps.wasm" ../maps.wasm\n';
  expect(move([['src/maps/maps.wasm', 'src/maps/core.wasm']], {
    'tools/build.sh': script, 'src/maps/maps.wasm': '', 'src/maps/core/Cargo.toml': '',
  }).ok).toBe(true);
  expect(read('tools/build.sh')).toContain('cp "$OUT/release/maps.wasm" ../core.wasm');
});

it('moves a clipped rule excerpt and the same comment without increasing the count', () => {
  const line = '/** Twin of kinds/sky/lighting/sun.wgsl for the day in this part of the sky. */';
  const note = '/** See kinds/sky/lighting/sun.wgsl */';
  expect(move([['src/kinds/sky/lighting/sun.wgsl', 'src/kinds/sky/cloud/sun.wgsl']], {
    'src/kinds/sky/lighting/sun.wgsl': '', 'src/kinds/sky/read.ts': line + '\n' + note,
    'tools/rules.json': JSON.stringify([{ rule: 'twice', key: 'sky/read.ts: says: ' + line.slice(0, 60) }]),
    'tools/slop.json': '{"sky/read.ts":{"comment-out":1}}',
  }).ok).toBe(true);
  expect(JSON.parse(read('tools/rules.json'))[0].key).toBe('sky/read.ts: says: ' + line.replace('lighting', 'cloud').slice(0, 60));
  expect(JSON.parse(read('tools/slop.json'))).toEqual({ 'sky/read.ts': { 'comment-unsure': 1 } });
});

it('keeps the literal page address and resolves an import inside a labelled rule example', () => {
  const script = '<script src="./src/ui/panel-example.ts"></script>';
  const fixture = `const fault = ['layer', 'src/engine/probe.ts', "import { screen } from '../ui/panel-example';"];`;
  expect(move([['src/ui/panel-example.ts', 'src/ui/drawing/panel-example.ts']], {
    'src/ui/panel-example.ts': '', 'src/ui/note.ts': '/** See (./panel-example.ts). */', 'index.html': script, 'tests/unit/sample.ts': fixture,
  }).ok).toBe(true);
  expect(read('src/ui/note.ts')).toBe('/** See (./drawing/panel-example.ts). */');
  expect(read('index.html')).toBe(script.replace('ui/panel-example', 'ui/drawing/panel-example'));
  expect(read('tests/unit/sample.ts')).toBe(fixture.replace('ui/panel-example', 'ui/drawing/panel-example'));
});

it('follows the helper calls in a loop with two possible URL bases', () => {
  const source = 'const read = f => new URL(local(f) ? `./${f}` : `../src/maps/${f}`, import.meta.url);\n' +
    'for (const f of ["a.ts", "b.ts"]) read(f);';
  expect(move([['src/maps/a.ts', 'src/maps/detail/index.ts']], {
    'tools/read.mjs': source, 'tools/b.ts': '', 'src/maps/a.ts': '', 'src/maps/other.ts': '',
  }).ok).toBe(true);
  expect(read('tools/read.mjs')).toBe(source.replace('a.ts', 'detail/index.ts'));
});

it('names the new wasm destination without renaming the compiler output', () => {
  expect(move([['src/maps/maps.wasm', 'src/maps/core.wasm']], {
    'src/maps/maps.wasm': '', 'src/maps/core/Cargo.toml': '# copy maps.wasm beside core.ts.',
    'src/maps/core.ts': '// copy maps.wasm here.\n// hashes of maps.wasm',
  }).ok).toBe(true);
  expect(read('src/maps/core/Cargo.toml')).toBe('# copy maps.wasm to ../core.wasm.');
  expect(read('src/maps/core.ts')).toBe('// copy maps.wasm to core.wasm.\n// hashes of core.wasm');
});

it('moves the plain names of generated tables together without changing their suffix convention', () => {
  const list = "const plain = s => s.replace('.gen.', '.'); const names = ['day', 'night'].map(n => `src/maps/${n}.ts`);";
  const rows = ['day', 'night'].map(name => [`src/maps/${name}.gen.ts`, `src/maps/light/${name}.gen.ts`]);
  expect(move(rows, { 'src/maps/day.gen.ts': '', 'src/maps/night.gen.ts': '', 'src/maps/unchanged.ts': '', 'tests/names.ts': list }).ok).toBe(true);
  expect(read('tests/names.ts')).toBe(list.replace('src/maps/', 'src/maps/light/'));
});

it('keeps every file matched by a module prefix when its neighbours split', () => {
  const rows = [
    ['src/engine/photo-frame.ts', 'src/engine/frame/photo.ts'],
    ['src/session/group.ts', 'src/session/parts/index.ts'],
    ['src/session/group-work.ts', 'src/session/parts/work.ts'],
    ['src/engine/camera/lens.ts', 'src/engine/camera/path/lens.ts'],
  ];
  const files = Object.fromEntries(rows.map(([path]) => [path, '']));
  const loads = String.raw`modules.filter(id => /src\/engine\/(photo|other)|session\/group/.test(id))`;
  const guard = String.raw`return /^src\/engine\/(film\/|camera\/(lens|eyes\/))/.test(file)`;
  expect(move(rows, { ...files, 'tests/load.ts': loads, 'tools/checks/architecture/bare-imports.mjs': guard }).ok).toBe(true);
  for (const [path, expected] of [['tests/load.ts', rows.slice(0, 3)], ['tools/checks/architecture/bare-imports.mjs', rows.slice(3)]]) {
    const text = read(path);
    const pattern = new RegExp(text.slice(text.indexOf('/') + 1, text.lastIndexOf('/')));
    expect(rows.filter(([, to]) => pattern.test(to))).toEqual(expected);
    expect(pattern.test('src/session/parts/unrelated.ts')).toBe(false);
  }
});

it('keeps computed asset URLs relative when a folder moves as a whole', () => {
  const source = 'const read = n => new URL(`./flow/${n}.bin`, import.meta.url);';
  const result = move([['src/disc/read.ts', 'src/cosmos/disc/read.ts'], ['src/disc/flow/a.bin', 'src/cosmos/disc/flow/a.bin']], {
    'src/disc/read.ts': source, 'src/disc/flow/a.bin': '',
  });
  expect(result.ok).toBe(true);
  expect(read('src/cosmos/disc/read.ts')).toBe(source);
});

it('ignores a shadowed local parameter with the same name as a path helper', () => {
  const source = 'const read = n => new URL(`../src/maps/${n}.bin`, import.meta.url);\nread("a");\n[() => 1].forEach(read => read());';
  const result = move([['src/maps/a.bin', 'src/maps/detail/day.bin']], {
    'tools/read.mjs': source, 'src/maps/a.bin': '', 'src/maps/b.bin': '',
  });
  expect(result.ok).toBe(true);
  expect(read('tools/read.mjs')).toContain('read("detail/day")');
});

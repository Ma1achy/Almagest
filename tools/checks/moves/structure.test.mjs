import { expect, it } from 'vitest';
import { folderPlaces, SAYS } from '../rules.mjs';

function faults(rule, sources) {
  const places = folderPlaces(new Map(Object.entries(sources)));
  expect(SAYS[rule].split('. ').length).toBeGreaterThan(1);
  return places.filter(place => place.rule === rule);
}

it('requires the Rust filename at the module and ignores examples, comments and crate entry points', () => {
  const file = 'src/makers/land/sea/rust/src/lib.rs';
  const code = [
    '// #[path = "comment.rs"] mod wrong;',
    'const QUERY: &str = r#"#[path = "sample.rs"] mod wrong;"#;',
    '#[path = "../../math.rs"]', 'pub mod m;',
    '#[path = r#"other/geometry.rs"#] pub(crate) mod g;',
    '#[path = "motion.rs"] #[cfg(test)] mod locomotion;',
    '#[path = "sky/mod.rs"] mod sky;',
    '#[path = "shared/lib.rs"] mod shared;',
    '#[path = "../water.rs"] mod water;',
  ].join('\n');
  expect(faults('rust-mod-name', { [file]: code }).map(p => p.line)).toEqual([3, 5, 6]);
});

it('finds data in nested Rust crates even when the inventory skipped reading its bytes', () => {
  const root = 'src/makers/life/fauna/rust/';
  const data = ['body/a.body', 'sub/record.json', 'acts/run.cast', 'seeds.bin', 'src/pack.py', 'config.toml'];
  const names = [...data, 'lib.rs', 'sub/Cargo.toml', 'Cargo.lock', '.cargo/config.toml'].map(name => root + name);
  names.push('src/makers/life/fauna/records/a.body', 'tests/fixtures/rust/row.tsv');
  const found = folderPlaces(new Map(), new Set(names)).filter(hit => hit.rule === 'rust-dir-pure');
  expect(found.map(hit => hit.file)).toEqual([...data.map(name => root + name), 'tests/fixtures/rust/row.tsv']);
  expect(SAYS['rust-dir-pure']).toContain('Cargo');
});

it('lifts a sole child in source and tools and keeps crates and siblings intact', () => {
  const files = {
    'tools/measure/dust/results/ism14/a.csv': '',
    'tools/measure/dust/metrics.ts': '',
    'src/makers/land/climate/src/weather.rs': '',
    'src/makers/land/water/Cargo.toml': '',
    'src/makers/land/water/src/lib.rs': '',
    'src/core/value.ts': '',
    'tests/unit/core/foo/test.ts': '',
  };
  expect(faults('single-child-dir', files).map(p => p.file).sort()).toEqual([
    'src/makers', 'src/makers/land/climate', 'tools/measure', 'tools/measure/dust/results',
  ]);
});

it('checks each folder once at fourteen characters or three words', () => {
  const files = {
    'src/abcdefghijklm/a.ts': '',
    'src/abcdefghijklmn/a.ts': '',
    'src/abcdefghijklmn/b.ts': '',
    'tools/a-b-c/short-name/long-long-long-filename.mjs': '',
  };
  expect(faults('folder-name-budget', files).map(p => p.file).sort()).toEqual(['src/abcdefghijklmn', 'tools/a-b-c']);
});

it.each([
  "import '../../tools/tour';",
  "export * from '../../tools/tour.js';",
  "type Tour = import('../../tools/tour').Tour;",
  "void import('../../tools/tour?raw');",
  "const path = '../../tools/tour.ts'; void import(path);",
  "function load() { const path = '../../tools/tour.ts'; return import(path); }",
  "import.meta.glob('/tools/*.ts');",
  "new URL('../../tools/tour.ts', import.meta.url);",
  "import '/tools/tour.ts';",
])('keeps tool imports out of source in %s', code => {
  const files = new Map([['src/app/proof.ts', '\n' + code]]);
  const available = new Set([...files.keys(), 'tools/tour.ts']);
  expect(folderPlaces(files, available).filter(p => p.rule === 'no-src-imports-tools')).toMatchObject([
    { file: 'src/app/proof.ts', line: 2 },
  ]);
});

it('checks shader imports and leaves unrelated strings and tools that import source alone', () => {
  const files = {
    'src/app/light.wgsl': '// #import ../../tools/probe.wgsl',
    'tools/probe.wgsl': '',
    'tools/report.ts': "import '../src/app/work';",
    'src/app/work.ts': "const example = '../../tools/report.ts'; function ask(example) { return import(example); }",
  };
  expect(faults('no-src-imports-tools', files).map(p => p.file)).toEqual(['src/app/light.wgsl']);
});

it('allows source imports across subjects and reports the tool import on its own line', () => {
  const files = new Map([
    ['src/ui/sound/play.ts', "import '../../engine/sound/mix';\nimport '../../../tools/listen';"],
    ['src/ui/index.ts', ''],
    ['src/engine/sound/mix.ts', ''],
    ['src/engine/index.ts', ''],
    ['tools/listen.ts', ''],
  ]);
  expect(folderPlaces(files)).toMatchObject([
    { rule: 'no-src-imports-tools', file: 'src/ui/sound/play.ts', line: 2 },
  ]);
});

it('uses the law name before a generator suffix in Rust', () => {
  const path = 'src/core/math.rs';
  const source = ['#[path = "sum.gen.rs"] mod sum;', '#[path = "sky.twin.rs"] mod sky;', '#[path = "salt.gen.rs"] mod alias;'].join('\n');
  expect(faults('rust-mod-name', { [path]: source }).map(hit => hit.line)).toEqual([3]);
});

it('keeps the named habitats and island ecology in their own locations only', () => {
  const files = {
    'src/kinds/life/habitat-objects/world.ts': '',
    'src/makers/life/alien/island-ecology/belt.ts': '',
    'src/engine/render/habitat-objects/world.ts': '',
  };
  expect(faults('folder-name-budget', files).map(hit => hit.file)).toEqual(['src/engine/render/habitat-objects']);
});

it('counts handwritten files in a crate even where the mover leaves its contents alone', () => {
  const files = {
    'src/core/Cargo.toml': '',
    'src/core/math/constants.gen.rs': '',
    'src/core/math/function.twin.ts': '',
    ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['src/core/math/law' + i + '.rs', ''])),
  };
  expect(faults('crate-folder-size', files)).toEqual([]);
  expect(faults('crate-folder-size', { ...files, 'src/core/math/extra.ts': '' })).toMatchObject([{ file: 'src/core/math' }]);
});

import { expect, it } from 'vitest';
import { reach } from '../../tools/checks/dead/index.mjs';
import { joinedReport } from '../../tools/checks/dead/joined.mjs';

it('follows only tested cloud exports into their Rust grower', () => {
  const binary = 'src/cloud/cloud.wasm';
  const rust = 'src/cloud/rust/src/';
  const files = new Map(Object.entries({
    'index.html': '<script type="module" src="/src/main.ts"></script>',
    'src/main.ts': `import './cloud/live';`,
    'src/cloud/live.ts': `const c = load(new URL('./cloud.wasm', import.meta.url)); c.paint();`,
    [binary]: '',
    'src/cloud/rust/Cargo.toml': '[package]\nname = "cloud"',
    [rust + 'lib.rs']: `mod grow;
      #[no_mangle] pub extern "C" fn paint() {}
      #[no_mangle] pub extern "C" fn probe() { crate::grow::billow([1.0]); }
      #[no_mangle] pub extern "C" fn forgotten() { crate::grow::old(); }`,
    [rust + 'grow.rs']: `pub fn billow(values: [f32; 1]) { turn(); }
      fn turn() {}
      pub fn old() {}`,
    'src/cloud/archive.wasm': '',
    'tests/cloud.test.ts': `load(new URL('../src/cloud/cloud.wasm', import.meta.url)).probe();`,
  }));
  const exports = new Map([[binary, ['paint', 'probe', 'forgotten'].map(name => ({ name, kind: 'function' }))],
    ['src/cloud/archive.wasm', [{ name: 'height', kind: 'global' }]]]);
  const report = joinedReport(reach(files, exports), { full: true, match: 'src/cloud' });
  const evidence = name => report.rows.find(row => row.id.endsWith(name));
  expect(evidence('.wasm#paint')).toMatchObject({ state: 'page', from: ['src/cloud/live.ts'] });
  expect(evidence('.wasm#probe')).toMatchObject({ state: 'test', from: ['tests/cloud.test.ts'] });
  expect(evidence('grow.rs#billow')).toMatchObject({ state: 'test', from: [rust + 'lib.rs#probe'] });
  expect(evidence('grow.rs#turn')).toMatchObject({ state: 'test', from: [rust + 'grow.rs#billow'] });
  expect(evidence('grow.rs#old')).toMatchObject({ state: 'unreached' });
  expect(evidence('archive.wasm#height')).toMatchObject({ state: 'unreached', symbolType: 'global' });
});

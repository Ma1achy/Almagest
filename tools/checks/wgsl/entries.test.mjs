import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { entriesOf, programPlaces } from './entries.mjs';

const told = (files, rule) => programPlaces(new Map(Object.entries(files))).filter(one => !rule || one.rule === rule).map(({ rule, file, line, what }) => `${rule} ${file}:${line} ${what}`);
const COMPUTE = 'src/engine/a.wgsl', CALL = 'src/engine/a.gpu.ts';
const made = (entry, more = '') => `import code from './a.wgsl?raw';\n${more}const open = (device: GPUDevice) => device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: ${entry} } });`;

it('finds the program that 4c2795948 cut off the shader of the solid hits', () => {
  const of = name => readFileSync(new URL('../../../src/engine/render/' + name, import.meta.url), 'utf8'), at = name => 'src/engine/render/' + name;
  const names = ['things/hits/pass.gpu.ts', 'things/hits/merge.wgsl', 'picture/within-pixel/hit-code.ts', 'shaders/surface-hit.wgsl'];
  const files = Object.fromEntries(names.map(name => [at(name), of(name)]));
  expect(told(files)).toEqual([]);
  const whole = files[at('things/hits/merge.wgsl')];
  files[at('things/hits/merge.wgsl')] = whole.slice(0, whole.indexOf('struct HitSlice'));
  expect(told(files)).toEqual([expect.stringMatching(/^entry-missing .*hits\/pass\.gpu\.ts:\d+ compute joinThingHits /)]);
});

it('finds a misspelt name, and the program that is then asked for by nobody', () => {
  const shader = '@compute @workgroup_size(8, 8)\nfn layRows() {}';
  expect(told({ [COMPUTE]: shader, [CALL]: made("'layRows'") })).toEqual([]);
  expect(told({ [COMPUTE]: shader, [CALL]: made("'layRow'") })).toEqual([
    `entry-missing ${CALL}:2 compute layRow stands in no shader it is made of`, `entry-unnamed ${COMPUTE}:1 compute layRows`]);
});

it('does not take a program of another shader or of another stage for the one that is asked for', () => {
  const other = { 'src/engine/b.wgsl': '@compute @workgroup_size(1) fn layRows() {}' };
  expect(told({ ...other, [COMPUTE]: 'fn nothing() {}', [CALL]: made("'layRows'") }, 'entry-missing')).toHaveLength(1);
  expect(told({ [COMPUTE]: '@vertex fn layRows() {}', [CALL]: made("'layRows'") }, 'entry-missing')).toHaveLength(1);
});

it('follows a name through a helper, a table of passes, a type and a name put together', () => {
  const shader = '@compute @workgroup_size(1) fn lay_a() {}\n@compute @workgroup_size(1) fn lay_b() {}';
  const wrapped = call => `import code from './a.wgsl?raw';\nexport function open(device: GPUDevice) {\n const module = device.createShaderModule({ code });\n const pipe = (entryPoint: string) => device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint } });\n ${call}\n}`;
  for (const call of ["pipe('lay_a'); pipe('lay_b');", "const all = ['lay_a', 'lay_b']; all.map(one => pipe(one));", "const rows = [{ entry: 'lay_a' }, { entry: 'lay_b' }]; for (const { entry } of rows) pipe(entry);",
    "const from = { lay_a: 1, lay_b: 2 }; Object.keys(from).map(name => pipe(name));", "['a', 'b'].forEach(part => pipe('lay_' + part));", "const one = (part: 'a' | 'b') => pipe(`lay_${part}`);"]) expect(told({ [COMPUTE]: shader, [CALL]: wrapped(call) }), call).toEqual([]);
  expect(told({ [COMPUTE]: shader, [CALL]: wrapped("pipe('lay_a'); pipe('lay_c');") }, 'entry-missing')).toEqual([expect.stringContaining('compute lay_c')]);
});

it('tells of a name that it cannot read, and passes an entry in a comment', () => {
  expect(told({ [COMPUTE]: '@compute @workgroup_size(1) fn lay() {}', [CALL]: made('globalThis.name') }, 'entry-unread')).toHaveLength(1);
  expect(entriesOf('// @compute fn old() {}\n@compute @workgroup_size(SIDE, max(1, 2)) fn now() {}')).toEqual([{ stage: 'compute', name: 'now', line: 2 }]);
});

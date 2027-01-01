import { expect, it } from 'vitest';
import configWgsl from '../../../../../src/engine/render/volume/clouds/config.wgsl?raw';
import pagesWgsl from '../../../../../src/engine/render/volume/clouds/pages.wgsl?raw';
import { able, drawNative } from '../../../helpers/native';

const RANKS = 200;
const taken = (from: string, name: RegExp) => name.exec(from)![0];
const shared = ['sm', 'torn'].map(name => taken(configWgsl, new RegExp(`fn cl_${name}\\([\\s\\S]*?\\n\\}`))).join('\n');
const drawn = (parts: string, value: string) => [...drawNative(`${shared}
${parts}
@group(0) @binding(0) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(8) fn main(@builtin(global_invocation_id) id: vec3u) { let rank = (f32(id.x) + 0.5) / ${RANKS}.0; out[id.x] = ${value}; }`,
  [new Float32Array(RANKS)], [RANKS, 1], 1, 0)];
const mean = (values: number[]) => values.reduce((sum, x) => sum + x, 0) / values.length;

it.runIf(able)('leaves a drying cloud its water in parts, and in an even haze only where the lumps are too fine to see', () => {
  for (const share of [0.25, 0.5, 0.75]) {
    const near = drawn('', `cl_torn(${share}, rank, 0.0)`);
    expect(mean(near)).toBeGreaterThan(share - 0.05);
    expect(mean(near)).toBeLessThan(share + 0.05);
    expect(Math.min(...near)).toBe(0);
    expect(Math.max(...near)).toBe(1);
  }
  for (const share of [0.1, 0.5, 0.9]) for (const x of drawn('', `cl_torn(${share}, rank, 1.0)`)) expect(x).toBeCloseTo(share, 5);
});

it.runIf(able)('tears a sheet near the eye below the cells of its page, and leaves one far off even', () => {
  const fill = ['struct PageLumps \\{[\\s\\S]*?\\n\\}', 'const PAGE_SHEET[^\\n]*', 'fn page_fill\\([\\s\\S]*?\\n\\}'].map(x => taken(pagesWgsl, new RegExp(x))).join('\n');
  const sheet = (near: boolean, lost: number) => drawn(fill, `page_fill(PageLumps(${near}, 0.0, 0.0, 1.0, rank, ${lost}.0), 2.0, 1.0, 0.0, 30.0)`);
  for (const even of [sheet(false, 0), sheet(true, 1)]) for (const x of even) expect(x).toBeCloseTo(2, 5);
  const torn = sheet(true, 0);
  expect(Math.min(...torn)).toBe(0);
  expect(Math.max(...torn)).toBeGreaterThan(4);
  expect(mean(torn)).toBeGreaterThan(1.8);
  expect(mean(torn)).toBeLessThan(2.2);
});

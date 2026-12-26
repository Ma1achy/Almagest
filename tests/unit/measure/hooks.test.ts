import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { heatCode } from '../../../src/engine/volume/heat-shaders';
import { VT_MARCH_WGSL } from '../../../src/engine/volume/fill';
import { marchWith } from '../../../src/engine/volume/march-wgsl';
import { withCarried } from '../../../src/engine/volume/carried-wgsl';
import { withFlow } from '../../../src/engine/volume/flow-wgsl';
import { STUDY_HOST_WGSL, withStudy } from '../../../src/engine/study/study-wgsl';
import { markedShader, resolveShaderImports } from '../../../src/engine/shader-imports';
import { plainWgsl } from '../../../src/engine/gpu/wgsl-modules';

const read = (file: string) => readFileSync(`src/engine/volume/${file}`, 'utf8');
const at = 'engine/volume/shaders/dust-volume-march.wgsl', marked = markedShader(marchWith(VT_MARCH_WGSL), at), march = resolveShaderImports(marchWith(VT_MARCH_WGSL), at);

it('the heat view finds its places in every kind of march, and nothing of it is in the engine itself', () => {
  expect(march).not.toMatch(/vt_reads|\bheat[._]|\/\/ #(part|end|count) /);
  const kinds: Record<string, (text: string) => string> = { plain: t => t, carried: t => withCarried(t, read('shaders/carried.wgsl')), flows: t => withFlow(t, read('shaders/flow.wgsl')),
    ...Object.fromEntries((['debris', 'planetary', 'net', 'edge'] as const).map(k => [k, (t: string) => withStudy(t, STUDY_HOST_WGSL, k)])) };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(plainWgsl(kind(marked)), name).toBe(kind(march));
    const heat = heatCode(kind(marked));
    expect(heat, name).not.toMatch(/\/\/ #(part|end|count) /);
    for (const kernel of [1, 2, 3, 4]) expect(heat, name).toContain(`HEAT_kernel] = ${kernel}u;`);
  }
  expect(read('bindings.ts')).toContain('VT_STATS_BYTES = 48;');
});

it('a place that is lost, or one that the view does not know, is an error', () => {
  expect(() => heatCode(marked.replace('// #count block\n', ''))).toThrow('0 lines "#count block"');
  expect(() => heatCode(`${marked}\n// #count elsewhere\n`)).toThrow('elsewhere');
  expect(() => heatCode(march)).toThrow('0 lines');
});

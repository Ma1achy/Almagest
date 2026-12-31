import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { able, drawNative } from '../../../helpers/native';
import { add, scale, unit } from '../../../../../src/core/math/vec';
import { EAST, NORTH, PLACE } from '../../../../../src/makers/land/terrain/landforms/scene';
import { landKind } from '../../../../../src/makers/land/terrain/patterns/place';
import { GROUND_CELL_M } from '../../../../../src/engine/render/matter/surface/soil';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import { validateWgsl } from '../../../helpers/native/validate';
import { lawCode, seesLaws } from '../../../../../src/engine/render/ground/law';
import { shaderStats, surfaceHitCode } from '../../../../../src/engine/render/matter/surface/shader';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';

const laws = import.meta.glob<string>('../../../../../src/makers/land/terrain/patterns/chip/*.wgsl', { query: '?raw', import: 'default', eager: true });

it.each(Object.entries(laws))('compiles a pixel of ground that asks %s', (path, text) => {
  const code = surfaceHitCode(materialFrame(), undefined, 'soil', lawCode(text, { id: path, radiusM: 6371e3 }));
  if (process.env.KEEP) writeFileSync(process.env.KEEP, code);
  validateWgsl('ground law ' + path.split('/').at(-1), code);
  expect(code).not.toContain('groundSkin(cover');
  console.log(path.split('/').at(-1), shaderStats(code));
});

it.runIf(able)('finds the place of a pixel in its land to a tenth of a millimetre on a ball as wide as the Earth', () => {
  const radiusM = 6371e3, side = 32, asked = new Float32Array(8 * side * side), want: [number, number][] = [], ground = landKind('kind-spring-pool');
  for (let k = 0; k < side * side; k++) {
    const x = 60 * Math.sin(2.3 * k), y = 45 * Math.cos(1.1 * k), h = 60 + 3 * Math.sin(k);
    const d = unit(add(scale(PLACE, radiusM), add(scale(EAST, x), scale(NORTH, y)))), at = scale(d, radiusM + h);
    const cell = at.map(v => Math.round(v / GROUND_CELL_M));
    const [east, north] = ground.flat(d);
    want.push([east, north]);
    asked.set([...cell, h, ...at.map((v, i) => v - cell[i]! * GROUND_CELL_M), 0], 8 * k);
  }
  const code = lawCode(laws[Object.keys(laws).find(path => path.endsWith('spring-pool.wgsl'))!]!, { id: 'spring-pool', radiusM });
  const found = drawNative(reachableShader([`const GROUND_CELL = ${GROUND_CELL_M}.0;`, code.slice(0, code.indexOf('// The law of a place, asked')), code.slice(code.indexOf('fn lawPlace('), code.indexOf('fn lawSkin(')), `
@group(0) @binding(0) var<storage, read> asked: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = id.y * ${side}u + id.x;
  out[n] = vec4f(lawPlace(vec3i(asked[2u * n].xyz), asked[2u * n + 1u].xyz, asked[2u * n].w), 0.0, 0.0);
}`].join('\n'), ['main']), [asked, new Float32Array(4 * side * side)], [side, side], 1);
  const off = Math.max(...want.flatMap(([x, y], k) => [Math.abs(x - found[4 * k]!), Math.abs(y - found[4 * k + 1]!)]));
  console.log('place off by m', off);
  expect(off).toBeLessThan(1e-4);
});

it('asks the laws only for light that an eye sees', () => {
  const at = (um: number) => ({ channels: [[[um, 1]], [[um, 1]], [[um, 1]]] as [number, number][][], z: 0 });
  expect(seesLaws(at(.55))).toBe(true);
  expect(seesLaws(at(10))).toBe(false);
});

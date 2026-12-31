import { expect, it } from 'vitest';
import { apartPlaces } from '../../../../../tools/checks/wgsl/apart.mjs';
import apart from '../../../../../src/core/physics/frames/apart.wgsl?raw';
import { able, runNative } from '../../../helpers/native';

it('refuses the difference of a split place written out by hand, in every form that was in use', () => {
  const said = (line: string) => apartPlaces(new Map([['src/a/draw.wgsl', `fn f() {\n  let x = ${line};\n}`]])).length;
  for (const line of [
    '(high - origin) + (low - residual)',
    '((v.origin - p.high) + (v.residual - p.low) + v.shift * v.back) * v.metres',
    '((high - view.origin) + (low - view.residual) - view.shift * view.back) * view.metres',
    '((v.origin - w.point.high) + (v.residual - w.point.low) + v.shift * v.back) * v.metres',
    '(p - v.origin) - v.residual - v.shift * v.back',
    '(item.posHi - v.origin) + (item.posLo - v.residual) - v.shift * v.back',
    '(inst.posHi - viewRow.origin) + (inst.posLo - viewRow.residual) + (1.0 - grow) * inst.parentOffset',
  ]) expect(said(line), line).toBe(1);
  for (const line of ['apart(p.high, p.low, v.origin, v.residual, v.spare)', '(t_hi - t_lo) + (b_hi - b_lo)', '(a - b) + (c - d)', 'v.origin + v.residual']) expect(said(line), line).toBe(0);
});

it.runIf(able)('keeps a tenth of a millimetre between places at the radius of the Earth, where one float has steps of half a metre', () => {
  const at = [6371000.123456, -2345678.9, 1234567.8], to = at.map((x, k) => x + [1.2345, -.5, .0001][k]!);
  const split = (p: number[]) => { const high = p.map(Math.fround); return [...high, 0, ...p.map((x, k) => x - high[k]!), 0]; };
  const out = runNative(`${apart}
@group(0) @binding(0) var<storage, read> rows: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> output: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  output[id.x] = apart(rows[2].xyz, rows[3].xyz, rows[0].xyz, rows[1].xyz, rows[0].w)[id.x];
}`, [new Float32Array([...split(at), ...split(to)]), new Float32Array(3)], 3);
  [1.2345, -.5, .0001].forEach((x, k) => expect(out[k]).toBeCloseTo(x, 5));
});

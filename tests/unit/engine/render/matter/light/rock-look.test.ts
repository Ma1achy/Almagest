import { expect, it } from 'vitest';
import { matterCode } from '../../../../../../src/engine/render/matter/compose';
import { able, runNative } from '../../../../helpers/native';
import rows from './rock-look.json';

// source: cloud/rock-look, rock-look/law.ts, matteE, matte, matteAll and reflect divided by mi.
// source: rows [rho, r = alpha, mi, mo, E, matte/sr, matteAll, BRDF/sr], orthogonal azimuths, dielectric F0 = 0.04.
it.runIf(able)('matches the old rock reflection law across angle, roughness and albedo', () => {
  const code = matterCode() + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> inputs: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = inputs[id.x];
  let i = vec3f(sqrt(1.0 - p.z*p.z), 0, p.z);
  let o = vec3f(0, sqrt(1.0 - p.w*p.w), p.w);
  var s: Skin;
  s.n = vec3f(0,0,1);
  s.clear = 1.0;
  s.sent = vec3f(p.x);
  s.rough = p.y;
  s.front = 0.04;
  s.eon = 1.0;
  let all = eon_matte_all(s.sent, p.y, p.w) * (1.0 - gloss_e(vec3f(s.front), p.y, p.w));
  result[id.x] = vec4f(eon_e(p.w,p.y), eon_matte(s.sent,p.y,p.z,p.w,dot(i,o)).x,
    all.x, surface_sun(s,i,0.0,o).x / p.z);
}`;
  const inputs = Float32Array.from(rows.flatMap(row => row.slice(0, 4)));
  const actual = runNative(code, [new Uint32Array(4), inputs, new Float32Array(inputs.length)], rows.length);
  const errors = [0, 1, 2, 3].map(k => Math.max(...rows.map((row, i) => Math.abs(actual[4*i+k]! - row[4+k]!))));
  // source: float32 roundoff, half a 16-bit UNORM step for gloss, and the measured BRDF residual over these 216 rows.
  for (const [k, limit] of [2e-7, 1e-7, 0.5 / 65535, .00031].entries()) expect(errors[k], String(errors)).toBeLessThan(limit);
});

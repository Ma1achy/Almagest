import { expect, it } from 'vitest';
import erf from '../../../../../../src/core/math/integration/erf.wgsl?raw';
import numbers from '../../../../../../src/core/math/numbers.wgsl?raw';
import phase from '../../../../../../src/engine/render/shaders/phase.wgsl?raw';
import { nebulaShaders } from '../../../../../../src/engine/render/volume/nebulae/shaders';
import { NebulaRow } from '../../../../../../src/engine/render/volume/nebulae/layout';
import { runNative } from '../../../../helpers/native';
import { evenGas } from './run';

const MADE = `fn made(which: u32) -> NebPieces {
  let i = f32(which);
  var ray = neb_begin(1.0 + 0.3 * i, 11.0 + 0.7 * i, NEB_PIECES);
  for (var k = 0u; k < NEB_PIECES; k++) {
    ray.emission[k] = vec3f(1.0 + i, 2.0, 0.1 * i) * (1.0 + f32(k));
    ray.extinction[k] = vec3f(0.01, 0.02, 0.03) * (1.0 + f32((which * 5u + k) % 4u));
  }
  return ray;
}`;
const passed = `  var at = 0.0;
  while (at < 60.0) {
    let next = neb_until(0u, at, at + 0.37);
    let step = neb_step(0u, at, next);
    sum += vec4f(step.glow.xy, step.depth.xz);
    at = next;
  }`;
const alone = `  for (var i = 0u; i < id.x; i++) {
    let ray = made(i);
    for (var k = 0u; k < ray.count; k++) { sum += vec4f(ray.emission[k].xy, ray.extinction[k].xz) * (ray.to_m - ray.from_m) / f32(ray.count); }
  }`;
const MOST = 40;

function sums(how: string) {
  const code = [phase, `
@group(0) @binding(0) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(1) var<storage, read> ask: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> told: array<vec4f>;
${evenGas}`, numbers, erf, ...nebulaShaders, MADE].join('\n').replace(/^\/\/\s*#import\s+.+$/gm, '').replace('let ray = neb_ray(off, eye, d, pixel);', 'let ray = made(off / NEBULA_ROWS);') + `
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  neb_none();
  var sum = vec4f(0.0);
  for (var i = 0u; i < id.x; i++) { neb_meet(0u, NEBULA_ROWS * i, vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.0, vec2f(0.0, 1e9), 1e-3); }
${how}
  told[2u * id.x] = sum;
  told[2u * id.x + 1u] = vec4f(f32(neb_lost), f32(neb_taken), 0.0, 0.0);
}`;
  const rows = new Float32Array(4 * NebulaRow.rows * MOST);
  for (let i = 0; i < MOST; i++) rows.set([0, 0, 10, 9], 4 * NebulaRow.rows * i);
  return runNative(code, [rows, new Float32Array(4), new Float32Array(8 * (MOST + 1))], MOST + 1);
}

it('keeps all the light and all the shade of nebulae on one ray, however many overlap', () => {
  const held = sums(passed), whole = sums(alone);
  for (let n = 1; n <= MOST; n++) {
    for (let c = 0; c < 4; c++) expect(held[8 * n + c]! / whole[8 * n + c]!, `${n} nebulae, ${c}`).toBeCloseTo(1, 4);
    expect(held[8 * n + 4], `${n} nebulae passed without their light`).toBe(0);
  }
});

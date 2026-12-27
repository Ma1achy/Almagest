import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { NOISE_ORDER, fbm, n3 } from '../../../src/makers/land/planet-lava/fast';
import { ThrownRows } from '../../../src/engine/body/thrown';
import thrownWgsl from '../../../src/engine/body/shaders/thrown.wgsl?raw';

it('throws up plumes and a disc as the old picture maker did, from the shader\'s own text', () => {
  const given = [[1.3, -2.7, 9.1], [-300.2, 14.8, 0.35], [77.77, 255.5, -1.25], [0.1, 0.2, 0.3]], code = thrownWgsl.slice(thrownWgsl.indexOf('fn thrown_p('), thrownWgsl.indexOf('fn thrown_smooth'));
  const out = new Float32Array(4 * given.length), all = new Float32Array(4 * ThrownRows.rows); all.set(Array.from(NOISE_ORDER), ThrownRows.float('order'));
  new WgslExec(new WgslParser().parse(`${ThrownRows.wgsl()}\n@group(0) @binding(26) var<storage, read> rows: array<vec4f>;\nfn thrown_row(i: u32) -> vec4f { return rows[i]; }\n${code}\n@group(0) @binding(0) var<storage, read> given: array<vec4f>;\n@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let p = given[id.x].xyz; out[id.x] = vec4f(thrown_n3(p), thrown_fbm(p, 0.24, 7, 0.62, 0.02), 0.0, 0.0); }`))
    .dispatchWorkgroups('main', [given.length, 1, 1], { 0: { 0: new Float32Array(given.flatMap(g => [...g, 0])), 1: out, 26: all } });
  given.forEach((g, k) => { expect(out[4 * k]!).toBeCloseTo(n3(g[0]!, g[1]!, g[2]!), 3); expect(out[4 * k + 1]!).toBeCloseTo(fbm(g[0]!, g[1]!, g[2]!, 0.24, 7, 0.62, 0.02), 2); });
});

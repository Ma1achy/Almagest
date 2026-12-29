import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import source from '../../src/shaders/photometric/volume/starlight-fill.wgsl?raw';

it('keeps the mass of clouds on the coarse grid the starlight reads its dust from', () => {
  // A tilted cloud far smaller than a cell, and one as wide as three, 1.7 units from the centre.
  const c = Math.cos(.6), s = Math.sin(.6), cell = [.096, .042, .02];
  for (const size of [.004, .05]) {
    const rows = [1.72, .013, .003, 2, c, s, 0, 2 * size, -s * c, c * c, s, size, s * s, -c * s, c, .5 * size];
    const at: number[] = [];
    for (let i = -12; i <= 12; i++) for (let j = -26; j <= 26; j++) for (let k = -24; k <= 24; k++) at.push(1.7 + i * cell[0]!, .01 + j * cell[1]!, k * cell[2]!, 0);
    const code = `@group(0) @binding(0) var<storage, read> clouds: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> at: array<vec4f>;
var<private> job: vec4u = vec4u(0u, 0u, 0u, 1u);
${source.match(/fn cloud_mean\([\s\S]*?\n\}\n/)![0]}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { at[id.x].w = cloud_mean(at[id.x].xyz, vec2f(1.0, 0.0), vec3f(${cell.map(v => v.toFixed(4)).join(',')})); }`;
    const data = Float32Array.from(at);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', at.length / 4, { 0: [Float32Array.from(rows), data] });
    let sum = 0;
    for (let i = 3; i < data.length; i += 4) sum += data[i]! * cell[0]! * cell[1]! * cell[2]!;
    expect(Math.abs(sum / 2 - 1), `${size}`).toBeLessThan(.03);
  }
});

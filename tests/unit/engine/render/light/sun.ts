import type { Skin } from '../../../../../src/engine/render/matter/light';
import type { Vector3 } from '../../../../../src/core/physics/matter/types';
import hapke from '../../../../../src/core/physics/matter/hapke.wgsl?raw';
import soil from '../../../../../src/engine/render/matter/soil-law.wgsl?raw';
import matter from '../../../../../src/engine/render/matter/base.wgsl?raw';
import light from '../../../../../src/engine/render/matter/light/pass.wgsl?raw';
import { runReference } from '../../../helpers/native';

const shader = `${matter.slice(matter.indexOf('struct TissueLight'))}
${hapke}
${light.slice(0, light.indexOf('struct Layer'))}
${light.slice(light.indexOf('fn told_grow'), light.indexOf('fn matter_skin'))}
${light.slice(light.indexOf('fn mirror_grow'), light.indexOf('fn matter_sky'))}
${soil}
@group(0) @binding(0) var<storage, read> surface: array<vec4f>;
@group(0) @binding(1) var<storage, read> rays: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var s: Skin;
  s.n = surface[0].xyz; s.rough = surface[0].w;
  s.sent = surface[1].xyz; s.front = surface[1].w;
  s.mirror = surface[2].xyz; s.open = surface[2].w;
  s.warm = surface[3].xyz; s.clear = surface[3].w;
  s.through = surface[4].xyz;
  let ray = rays[2u * id.x];
  let colour = matter_sun(s, ray.xyz, ray.w, rays[2u * id.x + 1u].xyz);
  for (var c = 0u; c < 3u; c++) { result[3u * id.x + c] = colour[c]; }
}`;

export function sunlight(s: Skin, rays: Float64Array) {
  const surface = Float64Array.from([...s.n, s.rough, ...s.sent, s.front, ...s.mirror, s.open, ...s.warm, s.clear, ...s.through, 0]);
  const count = rays.length / 8;
  return runReference(shader, [surface, rays, new Float64Array(count * 3)], count);
}

export function integrateSun(s: Skin, eye: Vector3, n: number, both: boolean) {
  const rows = both ? 2 * n : n;
  const rays = new Float64Array(rows * 2 * n * 8);
  for (let a = 0; a < rows; a++) for (let b = 0; b < 2 * n; b++) {
    const z = (a + .5) / n - Number(both), r = Math.sqrt(1 - z * z), q = Math.PI * (b + .5) / n;
    rays.set([r * Math.cos(q), r * Math.sin(q), z, 0, ...eye, 0], 8 * (a * 2 * n + b));
  }
  const sum = [0, 0, 0];
  sunlight(s, rays).forEach((v, i) => { sum[i % 3]! += v * Math.PI / n / n; });
  return sum;
}

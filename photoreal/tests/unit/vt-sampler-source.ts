// The sampler's WGSL for the unit tests' interpreter: atlas and gas-map reads replaced by CPU filtering.
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import traverse from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import neb from '../../src/shaders/photometric/volume/vt-neb.wgsl?raw';
import dustIr from '../../src/shaders/photometric/volume/dust-ir.wgsl?raw';
import sample from '../../src/shaders/photometric/volume/vt-sample.wgsl?raw';
import type { V3 } from '../../src/photometric/volume/sample-twin';
import { GAS_TEXEL_WGSL } from './vt-fixture';

export function samplerSource(dims: V3[]): string {
  const strip = (s: string) => s.replace(/^\/\/\s*#import.*$/gm, '');
  let code = [field, traverse, neb, dustIr, sample].map(strip).join('\n');
  code = code.replace(/atomic<u32>/g, 'u32').replace(/atomicAdd\(&vt_stats\.(\w+), 1u\);/g, 'vt_stats.$1 += 1u;')
    .replace(/atomicMax\(&vt_stats\.(\w+), ([^;]+)\);/g, 'vt_stats.$1 = max(vt_stats.$1, $2);');
  code = code.replace(/^@group\(1\) @binding\(\d+\) var (t_\w+|s_vt): [^;]+;$/gm, '');
  code = code.replace(/fn dust_tile\(uvw: vec3f, lod: f32\) -> vec4f \{[\s\S]*?\n\}/, 'fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return vec4f(0.0); }');
  const dimsFn = `fn vt_atlas_dims(i: u32) -> vec3u {\n  switch i {\n${dims.map((d, i) => `    case ${i}u: { return vec3u(${d.join('u, ')}u); }`).join('\n')}\n    default: { return vec3u(1u); }\n  }\n}`;
  code = code.replace(/fn vt_atlas_dims\(i: u32\) -> vec3u \{[\s\S]*?\n\}/, dimsFn);
  code = code.replace(/fn vt_atlas\(i: u32, uvw: vec3f\) -> vec4f \{[\s\S]*?\n\}\n/, `
@group(2) @binding(0) var<storage, read> a_c0: array<vec4f>;
@group(2) @binding(1) var<storage, read> a_c1: array<vec4f>;
@group(2) @binding(2) var<storage, read> a_c2: array<vec4f>;
@group(2) @binding(3) var<storage, read> a_l0: array<vec4f>;
@group(2) @binding(4) var<storage, read> a_l1: array<vec4f>;
fn vt_atl_fetch(i: u32, k: u32) -> vec4f {
  switch i {
    case 0u: { return a_c0[k]; }
    case 1u: { return a_c1[k]; }
    case 2u: { return a_c2[k]; }
    case 3u: { return a_l0[k]; }
    default: { return a_l1[k]; }
  }
}
fn vt_atlas(i: u32, uvw: vec3f) -> vec4f {
  let d = vec3i(vt_atlas_dims(i));
  let c = uvw * vec3f(d) - 0.5;
  let i0 = vec3i(floor(c));
  let f = c - floor(c);
  var r = vec4f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let o = vec3i(i32(k & 1u), i32((k >> 1u) & 1u), i32((k >> 2u) & 1u));
    let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1) * select(1.0 - f.z, f.z, o.z == 1);
    let q = clamp(i0 + o, vec3i(0), d - 1);
    r += w * vt_atl_fetch(i, u32(q.x + d.x * (q.y + d.y * q.z)));
  }
  return r;
}
`);
  code = code.replace(/fn vt_gas_sample\(layer: u32, u: f32, v: f32, lod: f32\) -> vec4f \{[^\n]*\}\nfn vt_gas_levels\(\) -> u32 \{[^\n]*\}/, GAS_TEXEL_WGSL);
  if (!code.includes('0.004 * sin(0.3 * y)')) throw Error('gas texel substitution failed');
  return code;
}

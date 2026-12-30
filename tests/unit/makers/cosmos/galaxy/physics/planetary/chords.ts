import traverse from '../../../../../../../src/engine/render/volume/shaders/vt-traverse.wgsl?raw';
import shader from '../../../../../../../src/kinds/cosmos/nebula/planetary/march.wgsl?raw';
import type { PnTexels } from '../../../../../../../src/makers/cosmos/galaxy/physics/planetary/texels';
import { f16BitsToF32 } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/half';
import { declaration } from '../../../../../../../tools/build/twin.mjs';
import { runNative } from '../../../../../helpers/native';

const steps = ['PN_STEP', 'PN_STEPS', 'pn_steps'].map(name => declaration(shader, name)).join('\n');

export function pnSteps(chordPc: number, radiusPc: number, pixelPc: number) {
  const code = `${steps}
@group(0) @binding(0) var<storage, read_write> result: array<vec4f, 1>;
@compute @workgroup_size(1) fn main() {
  let v = result[0];
  result[0].x = pn_steps(v.x / v.y, v.z / v.y, v.w, v.y);
}`;
  return runNative(code, [Float32Array.of(chordPc, radiusPc, pixelPc, Infinity)], 1)[0];
}

const sampling = `
@group(0) @binding(0) var<storage, read> grid: array<vec4f, 3>;
@group(0) @binding(1) var<storage, read> atlas: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> rays: array<vec4f>;

fn texel(cell: vec3u) -> vec4f {
  let shape = vec3u(grid[0].xyz);
  let q = min(cell, shape - 1u);
  return atlas[(q.z * shape.y + q.y) * shape.x + q.x];
}

fn linear_sample(uv: vec3f) -> vec4f {
  let point = max(vec3f(0.), uv * grid[0].xyz - 0.5);
  let cell = vec3u(floor(point));
  let weight = fract(point);
  var planes: array<vec4f, 2>;
  for (var z = 0u; z < 2u; z++) {
    let a = cell + vec3u(0u, 0u, z);
    let b = a + vec3u(0u, 1u, 0u);
    let dx = vec3u(1u, 0u, 0u);
    planes[z] = mix(mix(texel(a), texel(a + dx), weight.x), mix(texel(b), texel(b + dx), weight.x), weight.y);
  }
  return mix(planes[0], planes[1], weight.z);
}
`;

function sample(name: string, source: string) {
  return declaration(source, name)!
    .replace('textureSampleLevel(t_tiles, s_vt, ', 'linear_sample(')
    .replace('vec3f(textureDimensions(t_tiles)), 0.0)', 'grid[0].xyz)');
}

const glow = declaration(shader, 'pn_glow')!;
const loop = glow.slice(glow.indexOf('var push ='), glow.indexOf('  } else {', glow.indexOf('sum *= dt')));
export const chordCode = `${steps}
${sampling}
${['PN_UNIT', 'PN_POWER', 'PN_COARSE_Z', 'vt_oct'].map(name => declaration(shader, name)).join('\n')}
const VT_TILES_NEBULAE = 0.0;
${sample('vt_stir', traverse)}
${sample('pn_light', shader)}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ray = rays[id.x];
  let R = grid[0].w;
  let oc = vec3f(ray.xy, 0.);
  let h2 = R * R - dot(oc, oc);
  var sum = vec3f(0.);
  if (h2 > 0.) {
    let map = grid[1]; let coarse = map;
    let wide = 0.; let show_eddy = 0.; let phase = vec3f(0.);
    let dl = vec3f(0., 0., 1.);
    let t0 = -sqrt(h2); let t1 = -t0;
    let speed = 1.;
    let fp = ray.z;
    let g = vec2f(R, grid[2].x);
    ${glow.slice(glow.indexOf('let chord ='), glow.indexOf('let show_eddy ='))}
    ${loop.replace('ray.jitter', 'ray.w')}
  }
  rays[id.x] = vec4f(sum, 0.);
}`;

export function chords(t: PnTexels, rays: Float32Array) {
  const grid = Float32Array.of(t.n + 2, t.n + 2, t.m, t.rOutPc, 0, 0, t.n, t.m, t.rmsPc, 0, 0, 0);
  return runNative(chordCode, [grid, Float32Array.from(t.texels, f16BitsToF32), rays], rays.length / 4);
}

import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import pyramid from '../../../src/engine/camera/shaders/look.wgsl?raw';
import common from '../../../src/engine/camera/shaders/look-common.wgsl?raw';
import display from '../../../src/engine/light/sky/display.wgsl?raw';
import sky from '../../../src/engine/light/sky/look.wgsl?raw';
import aces from '../../../src/engine/light/sky/aces.wgsl?raw';
import { LOOKS, LUMA, lookUniform } from '../../../src/engine/camera/graph/looks';
import { AREA, beside, H, part, W, type View } from '../planet-meter';

export * from '../planet-meter';

const show = new WgslParser().parse(`
${common}
struct Obs { screen_cfg: vec4f, flux_cfg: vec4f }
@group(0) @binding(0) var<storage, read> obs: Obs;
@group(0) @binding(1) var<storage, read> look: LookUniform;
@group(0) @binding(2) var<storage, read> auto_exp_ro: array<f32>;
@group(0) @binding(3) var<storage, read> sample: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> result: array<vec4f>;
var<private> sum_tap: vec4f;
var<private> blur_tap: f32;
${part(aces, 'fn srgb_encode', 'fn aces_toe')}
${part(display, 'fn display_primaries', '// Keep the preset')}
${part(pyramid, 'fn given(', 'fn light(')}
${sky.slice(sky.indexOf('fn white_balance('))
  .replaceAll('u_cam_opt.p3', '0.').replaceAll('u_cam_opt.opt2.w', '0.')
  .replace('textureSampleLevel(look_sum,look_sampler,uv,0.)', 'sum_tap')
  .replace('textureSampleLevel(look_blur,look_sampler,uv,0.).a', 'blur_tap')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let v = sample[id.x];
  let c = given(vec3f(v.x/auto_exp_ro[6]));
  sum_tap = vec4f(c, 0.);
  blur_tap = look_log(c,auto_exp_ro[5]/auto_exp_ro[6],look);
  if (v.y >= 0.) { sum_tap = vec4f(vec3f(v.y),v.z); blur_tap = v.w; }
  result[id.x] = look_output(vec3f(v.x*obs.flux_cfg.x),obs.screen_cfg.xy*.5);
}`);
export function levels(state: Float32Array, surfaces: number[], { world, look = 'gallery' }: View, taps?: number[][]) {
  const params = lookUniform(LOOKS[look], H, 1, undefined, world === undefined ? undefined : beside);
  const input = new Float32Array(surfaces.flatMap((s, i) => [s, ...taps?.[i] ?? [-1,0,0]]));
  const out = new Float32Array(input.length);
  new WgslExec(show).dispatchWorkgroups('main', surfaces.length, { 0: [Float32Array.of(W,H,0,0,AREA,0,0,0), params, state, input, out] });
  return surfaces.map((_, i) => 255 * LUMA.reduce((y, w, k) => y + w * out[4*i+k]!, 0));
}

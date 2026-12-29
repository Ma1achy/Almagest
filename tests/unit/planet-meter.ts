import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import bins from '../../src/shaders/photometric/meter-bins.wgsl?raw';
import hist from '../../src/shaders/photometric/auto-exposure-hist.wgsl?raw';
import reading from '../../src/shaders/photometric/light-reading.wgsl?raw';
import constants from '../../src/shaders/photometric/generated/constants.wgsl?raw';
import pyramid from '../../src/shaders/photometric/look.wgsl?raw';
import common from '../../src/shaders/photometric/look-common.wgsl?raw';
import display from '../../src/shaders/photometric/sky-and-lensing/display.wgsl?raw';
import sky from '../../src/shaders/photometric/sky-and-lensing/look.wgsl?raw';
import aces from '../../src/shaders/photometric/sky-and-lensing/aces.wgsl?raw';
import { installLook } from '../../src/graph/observe';
import { LOOKS, LUMA, type LookId } from '../../src/graph/looks';
import { lookUniform } from '../../src/photometric/gpu/look';
import { displayLevels, lookLevel, meterWeights } from '../../src/photometric/observe/tone';
import { besideLook, worldMeter, worldShare } from '../../src/photometric/observe/scene-exposure';
import { meterSubject, type Subject } from '../../src/photometric/meter-subject';
import { systemOf } from '../../src/photometric/body/living/scenes';
import { channelBands } from '../../src/photometric/spectra';
import { makeDefaultObs } from '../../src/session/defaults';

export const W = 1600, H = 1000, F = 1072, AREA = (206264.806 / F) ** 2;
export const cd = (l: number) => l / 1.08e-4;
export const mag = (m: number) => 10 ** ((22.5 - m) / 2.5);
export const ground = cd(1e4), moon = cd(.01), night = cd(1.5e-4), band = mag(20.5);
export type Patch = [fraction: number, surface: number, onSubject?: boolean];
export interface View { wide?: boolean; world?: number; subject?: Subject; look?: LookId }
const scene = systemOf('mars-globe')!;
const obs = makeDefaultObs();
installLook(obs, 'gallery');
const bands = { channels: channelBands(obs), z: 0 };
const beside = besideLook(scene, obs, bands)!;
const card = worldMeter(scene, beside, bands);
const blocks = W * H / 16;
export function uniform({ wide = true, world, subject = [0, 0, 0, 1], look = 'gallery' }: View) {
  const u = new Float32Array(72), camera = { ...obs };
  installLook(camera, look);
  u.set([2, 0, 12, 12, 1, AREA, 3600, 100, 12, 300, 0, wide ? 1e-12 : .05]);
  u.set(subject, 12);
  u[16] = .001; u[23] = 64; u[27] = 1;
  u.set([100, 102400], 28);
  u.set(displayLevels(camera), 36);
  u[39] = 4 * blocks;
  u.set(lookLevel(camera), 40);
  u.set([...meterWeights(camera), Number(wide)], 44);
  if (world !== undefined) { u.set(card, 52); u[56] = world; }
  return u;
}
export function disc(diameter: number): View {
  const radiusKm = 6000, dist = radiusKm * Math.hypot(1, 2 * F / diameter);
  const at: [number, number, number] = [0, 0, -dist];
  const world = worldShare([{ eyeKm: at, radiusKm }], Math.atan(Math.hypot(W, H) / 2 / F), 2 * Math.atan(H / 2 / F));
  const subject = meterSubject([{ at, radius: radiusKm, byArea: true }], W, H, F);
  return { world, subject };
}
export function part(s: string, from: string, to: string) {
  const i = s.indexOf(from), end = s.indexOf(to, i + from.length);
  if (i < 0 || end < 0) throw new Error(from + ' through ' + to);
  return s.slice(i, end);
}
const meter = `
${constants.match(/^const AUTO_EXPOSURE_.*$/gm)!.join('\n')}
${part(bins, 'struct AutoExposureUniform', '// Bins 0-63 hold')}
@group(0) @binding(0) var<storage, read> u_ae: AutoExposureUniform;
${bins.slice(bins.indexOf('fn world_bin('))}
`;
const build = new WgslParser().parse(`${meter}
struct Obs { screen_cfg: vec4f, flux_cfg: vec4f, display_weights: vec4f }
@group(0) @binding(1) var<storage, read> obs: Obs;
@group(0) @binding(2) var<storage, read> samples: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> sh_bins: array<u32>;
var<private> copies: u32;
${part(bins, 'fn metering_weight', 'fn publish_bins').replace(/atomicAdd\(&sh_bins\[(.*?)\], (.*)\);/g, 'sh_bins[$1] += copies * ($2);')}
@compute @workgroup_size(1) fn main() {
  for (var i = 0u; i < arrayLength(&samples); i++) {
    let p = samples[i];
    copies = u32(p.w);
    meter_block(vec3f(p.x * obs.flux_cfg.x), vec2u(p.yz));
  }
}`);
const adapt = new WgslParser().parse(`${meter}
@group(0) @binding(1) var<storage, read> sh_counts: array<u32>;
@group(0) @binding(2) var<storage, read_write> auto_exp_state: array<f32>;
${part(hist, 'var<private> aim:', 'fn optical_pixel')}
${part(hist, '// A dark lane', '@compute @workgroup_size(64)')}
${reading}
@compute @workgroup_size(1) fn main() {
${hist.slice(hist.indexOf('  for (var i=0u; i<8u; i++) { aim[i] = auto_exp_state'))}`);
export function histogram(patches: Patch[], u: Float32Array) {
  const input = patches.flatMap(([fraction, s, on]) => [s, on ? W / 8 : 1, on ? H / 8 : 1, Math.round(fraction * blocks)]);
  const out = new Uint32Array(256);
  new WgslExec(build).dispatchWorkgroups('main', 1, { 0: [u, Float32Array.of(W,H,0,0,AREA,1,1,0,1,1,1,1), new Float32Array(input), out] });
  return out;
}
export const fresh = () => { const s = new Float32Array(152); s.set([1, 1, .24]); return s; };
export function step(u: Float32Array, counts: Uint32Array, state: Float32Array = fresh()) {
  new WgslExec(adapt).dispatchWorkgroups('main', 1, { 0: [u, counts, state] });
  return state;
}
export function read(patches: Patch[], view: View) {
  const u = uniform(view);
  return step(u, histogram(patches, u));
}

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

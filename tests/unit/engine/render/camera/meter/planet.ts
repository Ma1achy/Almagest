import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import bins from '../../../../../../src/engine/render/camera/meter/bins.wgsl?raw';
import srgbWgsl from '../../../../../../src/engine/render/shaders/srgb.wgsl?raw';
import hist from '../../../../../../src/engine/render/camera/meter/auto-exposure-hist.wgsl?raw';
import { spread } from './counted';
import numbers from '../../../../../../src/core/math/numbers.wgsl?raw';
import reading from '../../../../../../src/engine/render/camera/meter/light-reading.wgsl?raw';
import constants from '../../../../../../src/generated/shaders/constants.gen.wgsl?raw';
import { installLook } from '../../../../../../src/engine/render/camera/graph/ideal';
import type { LookId } from '../../../../../../src/engine/render/camera/graph/looks';
import { displayLevels, lookLevel, meterWeights } from '../../../../../../src/engine/render/camera/observe/tone';
import { METER_STATE_WORDS, METER_WORDS } from '../../../../../../src/engine/render/camera/developed/numbers';
import { besideLook, worldMeter } from '../../../../../../src/engine/render/camera/meter/scene-exposure';
import { worldShare } from '../../../../../../src/engine/render/camera/meter/share';
import { meterSubject, type Subject } from '../../../../../../src/engine/render/camera/meter/subject';
import { LAND_VIEWS, landScene } from '../../../../../../src/kinds/land/planet/land/views';
import { channelBands } from '../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';

export const W = 1600, H = 1000, F = 1072, AREA = (206264.806 / F) ** 2;
export const cd = (l: number) => l / 1.08e-4;
export const mag = (m: number) => 10 ** ((22.5 - m) / 2.5);
export const ground = cd(1e4), moon = cd(.01), night = cd(1.5e-4), band = mag(20.5);
export type Patch = [fraction: number, surface: number, onSubject?: boolean];
export interface View { wide?: boolean; world?: number; subject?: Subject; look?: LookId }
const scene = landScene(LAND_VIEWS.find(v => v.id === 'mars-globe')!);
const obs = makeDefaultObs();
installLook(obs, 'gallery');
const bands = { channels: channelBands(obs), z: 0 };
export const beside = besideLook(scene, obs, bands)!;
const card = worldMeter(scene, beside, bands);
const blocks = W * H / 16;
export function uniform({ wide = true, world, subject = [0, 0, 0, 1], look = 'gallery' }: View) {
  const u = new Float32Array(80), camera = { ...obs };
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
${srgbWgsl}
${spread}
${constants.match(/^const AUTO_EXPOSURE_.*$/gm)!.join('\n')}
${part(bins, 'struct AutoExposureUniform', '// Bins 0-63 hold')}
@group(0) @binding(0) var<storage, read> u_ae: AutoExposureUniform;
${bins.slice(bins.indexOf('fn world_bin('))}
`;
// each light takes two rows: its three channels with the blocks it fills, and its cell
export const binsRun = `${meter}
struct Obs { screen_cfg: vec4f, flux_cfg: vec4f, display_weights: vec4f }
@group(0) @binding(1) var<storage, read> obs: Obs;
@group(0) @binding(2) var<storage, read> samples: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> sh_bins: array<u32>;
var<private> copies: u32;
${part(bins, 'fn metering_weight', 'fn publish_bins').replace(/atomicAdd\(&sh_bins\[(.*?)\], (.*)\);/g, 'sh_bins[$1] += copies * ($2);')}
@compute @workgroup_size(1) fn main() {
  for (var i = 0u; i < arrayLength(&samples); i += 2u) {
    let p = samples[i];
    copies = u32(p.w);
    meter_block(p.xyz * obs.flux_cfg.x, vec2u(samples[i + 1u].xy));
  }
}`;
export const adaptRun = `${meter}
${numbers}
@group(0) @binding(1) var<storage, read> sh_counts: array<u32>;
@group(0) @binding(2) var<storage, read_write> auto_exp_state: array<f32>;
${part(hist, 'var<private> aim:', 'fn optical_pixel')}
${part(hist, '// A dark lane', '@compute @workgroup_size(64)')}
${reading}
@compute @workgroup_size(1) fn main() {
${hist.slice(hist.indexOf('  for (var i=0u; i<8u; i++) { aim[i] = auto_exp_state'))}`;
const build = new WgslParser().parse(binsRun), adapt = new WgslParser().parse(adaptRun);
export function histogram(patches: Patch[], u: Float32Array) {
  const input = patches.flatMap(([fraction, s, on]) => [s, s, s, Math.round(fraction * blocks), on ? W / 8 : 1, on ? H / 8 : 1, 0, 0]);
  const out = new Uint32Array(METER_WORDS);
  new WgslExec(build).dispatchWorkgroups('main', 1, { 0: [u, Float32Array.of(W,H,0,0,AREA,1,1,0,1,1,1,1), new Float32Array(input), out] });
  return out;
}
export const fresh = () => { const s = new Float32Array(METER_STATE_WORDS); s.set([1, 1, .24]); return s; };
export function step(u: Float32Array, counts: Uint32Array, state: Float32Array = fresh()) {
  new WgslExec(adapt).dispatchWorkgroups('main', 1, { 0: [u, counts, state] });
  return state;
}
export function read(patches: Patch[], view: View) {
  const u = uniform(view);
  return step(u, histogram(patches, u));
}

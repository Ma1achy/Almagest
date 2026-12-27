import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import bins from '../../../src/engine/camera/shaders/meter-bins.wgsl?raw';
import meter from '../../../src/engine/camera/shaders/auto-exposure-hist.wgsl?raw';
import common from '../../../src/engine/camera/shaders/look-common.wgsl?raw';
import shader from '../../../src/engine/light/sky/look.wgsl?raw';
import old from '../../fixtures/old-film/globes.json';
import { LOOKS, LUMA, lookMatrix, lookUniform } from '../../../src/engine/camera/graph/looks';
import { AUTO_EXPOSURE_MIN_LOG2 } from '../../../src/engine/camera/camera-optics';
import { radiance } from '../../../src/core/planck';
import { systemOf } from '../../../src/kinds/planet/living/scenes';
import { besideLook, worldMeter } from '../../../src/engine/camera/observe/scene-exposure';
import { channelBands } from '../../../src/makers/galaxy/spectra';
import type { ObsState } from '../../../src/makers/galaxy/types';
import { defaultSessionState } from '../../../src/session/renderer-session';

const take = (s: string, name: string) => { const i = s.indexOf(`fn ${name}(`), one = s.indexOf('\n', i); return s[one - 1] === '}' ? s.slice(i, one + 1) : s.slice(i, s.indexOf('\n}', i) + 3); };
const struct = common.slice(common.indexOf('struct LookUniform'), common.indexOf('\n}', common.indexOf('struct LookUniform')) + 2), screen = (x: number) => 255 * (x < .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
const IO = '@group(0) @binding(0) var<storage, read> given: array<f32>;\n@group(0) @binding(1) var<storage, read_write> out: array<f32>;\n';
const first = () => defaultSessionState(800, 500).obs, bandsOf = (o: ObsState) => ({ channels: channelBands(o), z: 0 });
function read(light: number[], world: readonly number[], share = 1) {
  const out = new Float32Array(2), code = `${IO}const AUTO_EXPOSURE_MIN_LOG2 = ${AUTO_EXPOSURE_MIN_LOG2}.0; struct Ae { world: vec4f, world_: vec4f } var<private> u_ae: Ae; var<private> sh_counts: array<u32, 256>;
fn wide_meter() -> bool { return true; }
${['level_width', 'level_bin', 'world_bin', 'world_start'].map(f => take(bins, f)).join('\n')}
${take(meter, 'level_percentile')}
${take(meter, 'world_light')}
@compute @workgroup_size(1) fn main() { u_ae.world = vec4f(given[0], given[1], given[2], given[3]); u_ae.world_ = vec4f(given[4], 0.0, 0.0, 0.0);
  for (var i = 5u; i < ${light.length + 5}u; i++) { sh_counts[64u + level_bin(given[i])] += 4u; sh_counts[192u + world_bin(given[i] / u_ae.world.x)] += 1u; }
  let got = world_light(); out[0] = got.x; out[1] = got.y; }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [new Float32Array([...world, share, ...light]), out] });
  return { share: out[0]!, level: out[1]! };
}
function film(u: Float32Array, rgb: number[][]) {
  const out = new Float32Array(3 * rgb.length), code = `${struct}\n@group(0) @binding(0) var<uniform> look: LookUniform; @group(0) @binding(1) var<storage, read> light: array<f32>; @group(0) @binding(2) var<storage, read_write> out: array<f32>;
${['old_film', 'film_inside', 'curved_film', 'any_film'].map(f => take(shader, f)).join('\n')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = 3u * id.x; let y = any_film(vec3f(light[i], light[i + 1u], light[i + 2u]), look); out[i] = y.x; out[i + 1u] = y.y; out[i + 2u] = y.z; }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [rgb.length, 1, 1], { 0: { 0: u, 1: new Float32Array(rgb.flat()), 2: out } });
  return rgb.map((_, i) => [0, 1, 2].map(k => screen(out[3 * i + k]!)));
}

it.each(old.globes)('develops the light of the old $id into its old picture', g => {
  const scene = systemOf(g.id)!, o = first(), bands = bandsOf(o), look = besideLook(scene, o, bands)!, world = worldMeter(scene, look, bands), m = lookMatrix(look.white);
  const share = (light: number[], um: number) => { const at = Math.max(1, Math.min(old.um.length - 1, old.um.findIndex(x => x > um) < 0 ? old.um.length - 1 : old.um.findIndex(x => x > um))), a = old.um[at - 1]!, b = old.um[at]!, t = Math.min(1, Math.max(0, (um - a) / (b - a))), of = (k: number) => light[k]! * old.um[k]! ** 5 * Math.expm1(14387.77 / (old.um[k]! * g.T)); return of(at - 1) * (1 - t) + of(at) * t; };
  const cones = (light: number[]) => bands.channels.map(c => c.reduce((s, [um, w]) => s + w * share(light, um) * radiance(g.T, um), 0)), rgb = (light: number[]) => { const c = cones(light); return m.map(r => r.reduce((s, v, k) => s + v * c[k]!, 0)); };
  const ours = g.light.map(rgb), y = (c: number[]) => c.reduce((s, v, i) => s + v * LUMA[i]!, 0), unit = ours.reduce((s, c) => s + y(c), 0) / g.rgb.reduce((s, c) => s + y(c), 0), k = world[0] / (unit / Math.PI);
  const got = read([...g.lit.map(x => x * unit * k), ...Array<number>(300).fill(0)], world), exposure = 1 / got.level, want = g.exposure / (unit * k);
  const shown = film(lookUniform(LOOKS.gallery, 500, 1, undefined, look), ours.map(c => c.map(x => x * k * exposure))), off = shown.flatMap((c, i) => c.map((x, j) => x - g.picture[i]![j]!)), rms = Math.sqrt(off.reduce((s, x) => s + x * x, 0) / off.length), mean = [0, 1, 2].map(j => off.filter((_, i) => i % 3 === j).reduce((s, x) => s + x, 0) / shown.length);
  if (process.env.SHOW) console.log(g.id, 'exposure', (exposure / want).toFixed(3), 'mean off', mean.map(x => x.toFixed(2)).join(' '), 'rms', rms.toFixed(2), 'greatest', Math.max(...off.map(Math.abs)).toFixed(1));
  expect(Math.abs(exposure / want - 1)).toBeLessThan(.03); mean.forEach(x => expect(Math.abs(x)).toBeLessThan(2)); expect(rms).toBeLessThan(2);
});
it('has the numbers of the old curve', () => {
  const u = lookUniform(LOOKS.world, 500, 1); expect(u[3]).toBe(3); expect(u[7]).toBe(1);
  const [a, b] = film(u, [[.6, .6, .6], [.264, .264, .264]]); a!.forEach(x => expect(Math.abs(x - 199)).toBeLessThan(1)); b!.forEach(x => expect(Math.abs(x - 145)).toBeLessThan(1));
  const [c] = film(u, [[.5, -.1, .2]]); expect(Math.min(...c!)).toBeCloseTo(0, 1);
});
it('leaves galaxies, nebulae and holes as they were, to the bit', () => {
  expect(take(shader, 'look_output')).toMatch(/if \(look\.q0\.w > \.5\) \{ world = auto_exp_ro\[146\]; \}[\s\S]*if \(world <= 0\.\) \{ return seen; \}/);
});

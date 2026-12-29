/** The look of worlds (graph/looks.ts `world`, observe/scene-exposure.ts): the developing of cloud/planet-surfaces by its own numbers, and where it holds. */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import bins from '../../src/shaders/photometric/meter-bins.wgsl?raw';
import meter from '../../src/shaders/photometric/auto-exposure-hist.wgsl?raw';
import common from '../../src/shaders/photometric/look-common.wgsl?raw';
import shader from '../../src/shaders/photometric/sky-and-lensing/look.wgsl?raw';
import films from '../../src/shaders/photometric/sky-and-lensing/films.wgsl?raw';
import old from '../fixtures/old-film/globes.json';
import { DEFAULT_LOOK, LOOKS, LUMA, OLD_FILMS, lookMatrix, type LookId } from '../../src/graph/looks';
import { installLook } from '../../src/graph/observe';
import { AUTO_EXPOSURE_MIN_LOG2 } from '../../src/photometric/camera-optics';
import { LAND_VIEWS } from '../../src/photometric/body/land/views';
import { radiance } from '../../src/photometric/body/planck';
import { SYSTEMS, systemOf } from '../../src/photometric/body/living/scenes';
import type { BodyScene } from '../../src/photometric/body/scene';
import { lookUniform } from '../../src/photometric/gpu/look';
import { besideLook, cardLight, lookIn, seenIn, worldMeter, worldShare } from '../../src/photometric/observe/scene-exposure';
import { lookLevel } from '../../src/photometric/observe/tone';
import { channelBands } from '../../src/photometric/spectra';
import type { ObsState } from '../../src/photometric/types';
import { defaultSessionState } from '../../src/session/renderer-session';
import { NAMED } from '../../src/ui/by-name';
import { lookOf } from '../../src/ui/scene-look';

const take = (s: string, name: string) => { const i = s.indexOf(`fn ${name}(`), one = s.indexOf('\n', i); return s[one - 1] === '}' ? s.slice(i, one + 1) : s.slice(i, s.indexOf('\n}', i) + 3); };
const struct = common.slice(common.indexOf('struct LookUniform'), common.indexOf('\n}', common.indexOf('struct LookUniform')) + 2), screen = (x: number) => 255 * (x < .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
const IO = '@group(0) @binding(0) var<storage, read> given: array<f32>;\n@group(0) @binding(1) var<storage, read_write> out: array<f32>;\n';
const first = () => defaultSessionState(800, 500).obs, bandsOf = (o: ObsState) => ({ channels: channelBands(o), z: 0 });
/** The shader's reading of these blocks: how far the picture is of a world, and the light that becomes 1 in the film. */
function read(light: number[], world: readonly number[], share = 1) {
  const out = new Float32Array(2), code = `${IO}const AUTO_EXPOSURE_MIN_LOG2 = ${AUTO_EXPOSURE_MIN_LOG2}.0; struct Ae { world: vec4f, world_: vec4f, world_top: vec4f } var<private> u_ae: Ae; var<private> sh_counts: array<u32, 320>;
fn wide_meter() -> bool { return true; }
${['level_width', 'level_bin', 'place_bin', 'world_bin', 'world_start'].map(f => take(bins, f)).join('\n')}
${['level_percentile', 'place_share', 'place_mean', 'place_stops'].map(f => take(meter, f)).join('\n')}
${take(meter, 'world_light')}
@compute @workgroup_size(1) fn main() { u_ae.world = vec4f(given[0], given[1], given[2], given[3]); u_ae.world_ = vec4f(given[4], 0.0, 0.0, 0.0);
  for (var i = 5u; i < ${light.length + 5}u; i++) { sh_counts[64u + level_bin(given[i])] += 4u; sh_counts[192u + world_bin(given[i] / u_ae.world.x)] += 1u; }
  let got = world_light(); out[0] = got.x; out[1] = got.y; }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [new Float32Array([...world, share, ...light]), out] });
  return { share: out[0]!, level: out[1]! };
}
/** The shader's film on colours in its unit. */
function film(u: Float32Array, rgb: number[][]) {
  const out = new Float32Array(3 * rgb.length), code = `${struct}\n@group(0) @binding(0) var<uniform> look: LookUniform; @group(0) @binding(1) var<storage, read> light: array<f32>; @group(0) @binding(2) var<storage, read_write> out: array<f32>;
${films.slice(films.indexOf('const FILM_LUMA'))}
${['old_film', 'film_inside', 'curved_film', 'any_film'].map(f => take(shader, f)).join('\n')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = 3u * id.x; let y = any_film(vec3f(light[i], light[i + 1u], light[i + 2u]), look); out[i] = y.x; out[i + 1u] = y.y; out[i + 2u] = y.z; }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [rgb.length, 1, 1], { 0: { 0: u, 1: new Float32Array(rgb.flat()), 2: out } });
  return rgb.map((_, i) => [0, 1, 2].map(k => screen(out[3 * i + k]!)));
}

it.each(old.globes)('develops the light of the old $id into its old picture', g => {
  const scene = systemOf(g.id)!, o = first(), bands = bandsOf(o), look = besideLook(scene, o, bands)!, world = worldMeter(scene, look, bands), m = lookMatrix(look.white);
  // Its light goes through our cones: against the star's at each wavelength, then the star's own, as the trace has it. A white card of the old program is a pi-th.
  const share = (light: number[], um: number) => { const at = Math.max(1, Math.min(old.um.length - 1, old.um.findIndex(x => x > um) < 0 ? old.um.length - 1 : old.um.findIndex(x => x > um))), a = old.um[at - 1]!, b = old.um[at]!, t = Math.min(1, Math.max(0, (um - a) / (b - a))), of = (k: number) => light[k]! * old.um[k]! ** 5 * Math.expm1(14387.77 / (old.um[k]! * g.T)); return of(at - 1) * (1 - t) + of(at) * t; };
  const cones = (light: number[]) => bands.channels.map(c => c.reduce((s, [um, w]) => s + w * share(light, um) * radiance(g.T, um), 0)), rgb = (light: number[]) => { const c = cones(light); return m.map(r => r.reduce((s, v, k) => s + v * c[k]!, 0)); };
  // One factor lays the old unit on ours, the same for every pixel: the picture is exposed by what is in it.
  const ours = g.light.map(rgb), y = (c: number[]) => c.reduce((s, v, i) => s + v * LUMA[i]!, 0), unit = ours.reduce((s, c) => s + y(c), 0) / g.rgb.reduce((s, c) => s + y(c), 0), k = world[0] / (unit / Math.PI);
  const got = read([...g.lit.map(x => x * unit * k), ...Array<number>(300).fill(0)], world), exposure = 1 / got.level, want = g.exposure / (unit * k);
  const shown = film(lookUniform(LOOKS.gallery, 500, 1, undefined, look), ours.map(c => c.map(x => x * k * exposure))), off = shown.flatMap((c, i) => c.map((x, j) => x - g.picture[i]![j]!)), rms = Math.sqrt(off.reduce((s, x) => s + x * x, 0) / off.length), mean = [0, 1, 2].map(j => off.filter((_, i) => i % 3 === j).reduce((s, x) => s + x, 0) / shown.length);
  if (process.env.SHOW) console.log(g.id, 'exposure', (exposure / want).toFixed(3), 'mean off', mean.map(x => x.toFixed(2)).join(' '), 'rms', rms.toFixed(2), 'greatest', Math.max(...off.map(Math.abs)).toFixed(1));
  expect(Math.abs(exposure / want - 1)).toBeLessThan(.03); mean.forEach(x => expect(Math.abs(x)).toBeLessThan(2)); expect(rms).toBeLessThan(2);
});
it('has the numbers of the old curve', () => {
  const u = lookUniform(LOOKS.world, 500, 1); expect(u[3]).toBe(3); expect(u[7]).toBe(1);
  // The rock lane's examples: a light of .6 gives 199, the Moon's plain, .44 of that, 145.
  const [a, b] = film(u, [[.6, .6, .6], [.264, .264, .264]]); a!.forEach(x => expect(Math.abs(x - 199)).toBeLessThan(1)); b!.forEach(x => expect(Math.abs(x - 145)).toBeLessThan(1));
  // Out of the screen's triangle: toward grey of the same light.
  const [c] = film(u, [[.5, -.1, .2]]); expect(Math.min(...c!)).toBeCloseTo(0, 1);
});
it('reads the light of the world and not the sky behind it, and a fixed light where the old picture had one', () => {
  const card = 1e6, lit = Array.from({ length: 400 }, (_, i) => card * .3 * (i + 1) / 400), sky = Array<number>(600).fill(.5);
  const plain = [card, .95, .6, 1]; expect(read(lit, plain).level).toBeCloseTo(card * .3 * .95 / .6, -5); expect(read([...lit, ...sky], plain).level).toBe(read(lit, plain).level);
  expect(read(lit, [card, .25, 1, 4]).level).toBeCloseTo(card * .25, 0); expect(read(sky, plain, .4).share).toBeCloseTo(.4, 6);
  // Night: whatever light there is; glowing ground brighter than any card.
  const night = read(Array.from({ length: 500 }, (_, i) => 2 * (i + 1) / 500), plain).level * .6; expect(night).toBeGreaterThan(1.5); expect(night).toBeLessThan(3);
  const glow = read(Array<number>(500).fill(50 * card), plain).level * .6 / card; expect(glow).toBeGreaterThan(30); expect(glow).toBeLessThan(100);
});
const worlds = (): { id: string; scene: BodyScene }[] => [...LAND_VIEWS.map(v => v.id), ...SYSTEMS.map(s => s.id)].filter((x, i, a) => a.indexOf(x) === i).map(id => ({ id, scene: systemOf(id)! }));
/** What a visitor who has set nothing sees a scene in: the look in use, or that of worlds beside it. */
const opened = (scene: BodyScene): LookId | undefined => { const o = first(), now = lookOf(scene.seenIn, o, null).obs ?? o; return besideLook(scene, now, bandsOf(now)) ? 'world' : now.look; };
it('opens no scene of a world in the look for galaxies', () => {
  expect(DEFAULT_LOOK).toBe('gallery'); const all = worlds(); expect(all.length).toBeGreaterThan(90);
  for (const { id, scene } of all) expect(['world', 'eye'], id).toContain(opened(scene));
  for (const [id, look] of [['mars-globe', 'world'], ['two-suns', 'world'], ['io-night', 'world'], ['orbit-terra', 'world'], ['water-coast-low', 'world'], ['low-orbit', 'eye'], ['wet-world', 'world'], ['giant-world', 'world']] as const) expect(opened(systemOf(id)!), id).toBe(look);
  for (const n of NAMED.filter(n => /valley|bog|vesper|meadow/.test(n.id)).slice(0, 6)) expect(opened(n.make(0n)), n.id).toBe('world');
});
it('gives each old picture its own film and exposure', () => {
  const o = first(), bands = bandsOf(o), of = (id: string) => { const s = systemOf(id)!, look = besideLook(s, o, bands)!; return { look, meter: worldMeter(s, look, bands), s }; };
  for (const [id, film] of [['moon-globe', 'planet-surfaces'], ['io-day', 'planet-lava'], ['orbit-rime', 'planet-geology'], ['dry-hoodoos', 'landforms'], ['water-falls-air', 'landforms-water']] as const) expect(of(id).look.film === film || of(id).look.film === OLD_FILMS[film], id).toBe(true);
  expect(of('moon-globe').meter.slice(1)).toEqual([.95, .6, 1]); expect(of('lava-orbit').meter[1]).toBe(.97); expect(of('dry-hoodoos').meter.slice(1)).toEqual([.95, .74, 0]);
  // A white card at the old exposure: 2e5 over pi on the night side; one at the geology's; the light for middle grey, .18, from cd m-2.
  expect(1 / of('lava-night').meter[1]).toBeCloseTo(2e5 / Math.PI, -1); expect(of('orbit-terra').meter[1]).toBe(1); const io = of('io-day'); expect(.18 / io.meter[1]).toBeCloseTo(.18 * .18 / 300 * cardLight(io.s), 6);
  // Full sun at one AU is some 1.3e5 lux, and a card sends back a pi-th.
  expect(cardLight(systemOf('two-suns')!)).toBeGreaterThan(0); expect(Math.abs(cardLight({ ...systemOf('wet-world')! }) * Math.PI / 1.33e5 - 1)).toBeLessThan(.06);
});
it('leaves a look alone that the visitor has chosen, in every kind of scene', () => {
  for (const id of ['mars-globe', 'low-orbit', 'wet-world']) for (const look of Object.keys(LOOKS) as LookId[]) {
    const o = first(), scene = systemOf(id)!; installLook(o, look); o.lookChosen = true;
    expect(lookOf(scene.seenIn, o, null)).toEqual({ obs: null, lent: null }); expect(besideLook(scene, o, bandsOf(o))).toBeUndefined();
    if (look !== seenIn(scene)) expect(lookIn(scene, o, bandsOf(o))).toBe(LOOKS[look]);
  }
  const film = { ...first(), filmDevice: 'portra' as const, lookChosen: true }; expect(besideLook(systemOf('mars-globe'), film, bandsOf(film))).toBeUndefined();
  // Chosen over a galaxy, the look of worlds is exposed for that galaxy.
  const o = first(); installLook(o, 'world'); expect(worldMeter(null, lookIn(null, o, bandsOf(o)), bandsOf(o))).toEqual([16, .95, .6, 1]);
  // A white by name goes before the sun's.
  expect(besideLook(systemOf('mars-globe'), { ...first(), whiteBalance: 'kelvin', whiteKelvin: 4000 }, bandsOf(first()))!.white).toBe(4000);
});
it('leaves galaxies, nebulae and holes as they were, to the bit', () => {
  const o = first(), bands = bandsOf(o); expect(besideLook(null, o, bands)).toBeUndefined(); expect(lookIn(null, o, bands)).toBe(LOOKS.gallery); expect(worldMeter(null, lookIn(null, o, bands), bands)).toEqual([0, 0, 0, 0]);
  const world = systemOf('two-suns')!, hole: BodyScene = { ...world, spheres: [...world.spheres, { id: 'hole', position: [0, 0, 0], radiusM: 1e4, temperatureK: 0, hole: {} as never }] }, sun: BodyScene = { ...world, spheres: world.spheres.filter(s => s.albedo === undefined) };
  for (const s of [hole, sun]) { expect(seenIn(s)).toBeUndefined(); expect(besideLook(s, o, bands)).toBeUndefined(); expect(lookIn(s, o, bands)).toBe(LOOKS.gallery); }
  // The numbers of `gallery` of b89082df1, and nothing in the rows that are new.
  const u = lookUniform(LOOKS.gallery, 500, 1); expect([...u.subarray(20)].every(x => x === 0)).toBe(true); expect([u[3], u[11], ...u.subarray(12, 19)].map(x => +x!.toFixed(6))).toEqual([1.75, .1, 1.5, 3, 2.4, .2, .7, .35, 5]);
  expect(lookLevel(o)).toEqual([.9, .085 ** (1 / 1.5), 2.5, 48]); expect(lookUniform(LOOKS.gallery, 500, 1, undefined, undefined)).toEqual(u);
  // Without a world its own function runs alone, and its text is that of before but for the film's branch and the last line.
  expect(take(shader, 'look_output')).toMatch(/if \(look\.q0\.w > \.5\) \{ world = select\(1\.,auto_exp_ro\[146\],look\.q0\.w < 1\.5\); \}[\s\S]*if \(world <= 0\.\) \{ return seen; \}/);
});
it('goes over without a step from the galaxy to a world, and stays there on its ground', () => {
  const half = .55, high = .8, at = (far: number, off = 0) => worldShare([{ eyeKm: [far * Math.sin(off), 0, -far * Math.cos(off)], radiusKm: 6000 }], half, high);
  const way = Array.from({ length: 600 }, (_, i) => at(6000 * (1 + 1000 * .985 ** i))); expect(way[0]).toBe(0); expect(way.at(-1)).toBe(1); for (let i = 1; i < way.length; i++) expect(Math.abs(way[i]! - way[i - 1]!)).toBeLessThan(.05);
  // Beside the picture it does not count, unless the eye is low over it.
  expect(at(60000, 2)).toBe(0); expect(at(6010, 2)).toBe(1); expect(worldShare([], half, high)).toBe(0);
  // follow_light: the look moves as the levels do, .45 s to a 1/e, and arrives.
  let seen = 0, t = 0; for (; seen < 1 && t < 10; t += 1 / 60) { const share = 1 - Math.exp(-1 / 60 / .45), next = seen + (1 - seen) * share; expect(next - seen).toBeLessThan(.037); seen = Math.abs(next - 1) < .004 ? 1 : next; }
  expect(t).toBeGreaterThan(2.3); expect(t).toBeLessThan(2.7); expect(meter).toContain('abs(world_to-aim_world.x) < .004');
});

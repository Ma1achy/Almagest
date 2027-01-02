import { present } from '../../../names/present';
// source: cloud/planet-surfaces, camera/graph/looks.ts world and camera/meter/scene-exposure.ts
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import bins from '../../../../../src/engine/render/camera/meter/bins.wgsl?raw';
import meter from '../../../../../src/engine/render/camera/meter/auto-exposure-hist.wgsl?raw';
import { countLevel, countWorld, spread } from '../camera/meter/counted';
import { DEFAULT_LOOK, lookFor, LOOKS, lookUniform, type LookId } from '../../../../../src/engine/render/camera/graph/looks';
import { SCATTERED } from '../../../../../src/engine/render/camera/graph/glare';
import { OLD_FILMS } from '../../../../../src/engine/run/config/films';
import { installLook } from '../../../../../src/engine/render/camera/graph/ideal';
import { AUTO_EXPOSURE_MIN_LOG2 } from '../../../../../src/engine/render/camera/optics';
import { LAND_VIEWS, landScene } from '../../../../../src/kinds/land/planet/land/views';
import { WORLD_NAMES, livingScene } from '../../../../../src/kinds/land/planet/living/example';
import { twoSuns, type BodyScene } from '../../../../../src/engine/simulate/worlds/scene';
import { besideLook, cardLight, lookIn, seenIn, worldMeter } from '../../../../../src/engine/render/camera/meter/scene-exposure';
import { worldShare } from '../../../../../src/engine/render/camera/meter/share';
import { lookLevel } from '../../../../../src/engine/render/camera/observe/tone';
import { channelBands } from '../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import type { ObsState } from '../../../../../src/makers/cosmos/galaxy/obs';
import { NAMED } from '../../../../../src/ui/search/by-name';
import { scenarioState } from '../../run/config/scenario-state';

const take = (s: string, name: string) => { const i = s.indexOf(`fn ${name}(`), one = s.indexOf('\n', i);
return s[one - 1] === '}' ? s.slice(i, one + 1) : s.slice(i, s.indexOf('\n}', i) + 3); };
const IO = '@group(0) @binding(0) var<storage, read> given: array<f32>;\n@group(0) @binding(1) var<storage, read_write> out: array<f32>;\n';
const first = () => scenarioState(800, 500).obs, bandsOf = (o: ObsState) => ({ channels: channelBands(o), z: 0 });
const worldSystems = [{ id: 'two-suns', make: twoSuns }, ...WORLD_NAMES.map(w => ({ id: `${w}-world`, make: () => livingScene(w) }))];
const worldOf = (id: string) => worldSystems.find(s => s.id === id)?.make() ?? landScene(LAND_VIEWS.find(v => v.id === id)!);
function read(light: number[], world: readonly number[], share = 1) {
  const out = new Float32Array(2),
    code = `${IO}const AUTO_EXPOSURE_MIN_LOG2 = ${AUTO_EXPOSURE_MIN_LOG2}.0; struct Ae { world: vec4f, world_: vec4f, tone: vec4f, cfg3: vec4f } var<private> u_ae: Ae; var<private> sh_counts: array<u32, 640>;
${spread}
fn wide_meter() -> bool { return true; }
${['level_bin', 'level_place', 'world_bin', 'world_start', 'world_wide', 'world_place'].map(f => take(bins, f)).join('\n')}
${bins.slice(bins.indexOf('fn level_width'), bins.indexOf('fn level_bin'))}
${countLevel}
${countWorld}
${take(meter, 'place_in')}
${take(meter, 'level_percentile')}
${take(meter, 'light_sent_back')}
@compute @workgroup_size(1) fn main() { u_ae.world = vec4f(given[0], given[1], given[2], given[3]); u_ae.world_ = vec4f(given[4], 0.0, 0.0, 0.0);
  for (var i = 5u; i < ${light.length + 5}u; i++) { count_level(given[i], 4u); count_world(given[i] / u_ae.world.x, 1u); }
  let got = light_sent_back(); out[0] = got.x; out[1] = got.y; }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [new Float32Array([...world, share, ...light]), out] });
  return { share: out[0]!, level: out[1]! };
}

it('reads the light of the world and not the sky behind it, and a fixed light where the old picture had one', () => {
  const card = 1e6, lit = Array.from({ length: 400 }, (_, i) => card * .3 * (i + 1) / 400), sky = Array<number>(600).fill(.5);
  const plain = [card, .95, .6, 3];
  expect(read(lit, plain).level).toBeCloseTo(card * .3 * .95 / .6, -5);
  expect(read([...lit, ...sky], plain).level).toBe(read(lit, plain).level);
  expect(read(lit, [card, .25, 1, 6]).level).toBeCloseTo(card * .25, 0); expect(read(sky, plain, .4).share).toBeCloseTo(.4, 6);
  const night = read(Array.from({ length: 500 }, (_, i) => 2 * (i + 1) / 500), plain).level * .6; expect(night).toBeGreaterThan(1.5); expect(night).toBeLessThan(3);
  const glow = read(Array<number>(500).fill(50 * card), plain).level * .6 / card; expect(glow).toBeGreaterThan(30); expect(glow).toBeLessThan(100);
});
const worlds = (): {
  id: string;
  scene: BodyScene }[] => [...LAND_VIEWS.map(v => v.id), ...worldSystems.map(s => s.id)].filter((x, i, a) => a.indexOf(x) === i).map(id => ({ id, scene: worldOf(id) }));
const opened = (scene: BodyScene): LookId | undefined => { const o = first(); return besideLook(scene, o, bandsOf(o)) ? 'world' : o.look; };
it('opens no scene of a world in the look for galaxies', () => {
  expect(DEFAULT_LOOK).toBe('signature'); const all = worlds(); expect(all.length).toBeGreaterThan(90);
  for (const { id, scene } of all) expect(opened(scene), id).toBe('world');
  for (const id of ['mars-globe', 'two-suns', 'io-night', 'orbit-terra', 'water-coast-low', 'low-orbit', 'wet-world', 'giant-world']) expect(opened(worldOf(id)), id).toBe('world');
  for (const n of NAMED.filter(n => /valley|bog|vesper|meadow/.test(n.id)).slice(0, 6)) expect(opened(present(n.make(0n))), n.id).toBe('world');
});
it('gives each old picture its own film and exposure', () => {
  const o = first(), bands = bandsOf(o), of = (id: string) => { const s = worldOf(id), look = besideLook(s, o, bands)!;
  return { look, meter: worldMeter(s, look, bands), s }; };
  for (const [id, film] of [
    ['moon-globe', 'planet-surfaces'],
    ['io-day', 'planet-lava'],
    ['orbit-rime', 'planet-geology'],
    ['dry-hoodoos', 'landforms'],
    ['water-falls-air', 'landforms-water']
  ] as const) expect(of(id).look.film === film || of(id).look.film === OLD_FILMS[film], id).toBe(true);
  expect(of('moon-globe').meter.slice(1)).toEqual([1, 1, 10]);
  expect(of('lava-orbit').meter[1]).toBe(.97);
  expect(of('dry-hoodoos').meter.slice(1)).toEqual([.95, .74, 2]);
  // source: white card exposure, 2e5/π and 0.18 middle grey
  expect(1 / of('lava-night').meter[1]).toBeCloseTo(2e5 / Math.PI, -1);
  expect(of('orbit-terra').meter[1]).toBe(1);
  const io = of('io-day');
  expect(.18 / io.meter[1]).toBeCloseTo(.18 * .18 / 300 * cardLight(io.s), 6);
  // source: full sun at one AU, about 1.3e5 lux divided by π for a diffuse white card
  expect(cardLight(worldOf('two-suns'))).toBeGreaterThan(0); expect(Math.abs(cardLight({ ...worldOf('wet-world') }) * Math.PI / 1.33e5 - 1)).toBeLessThan(.06);
});
it('leaves a look alone that the visitor has chosen, in every kind of scene', () => {
  for (const id of ['mars-globe', 'low-orbit', 'wet-world']) for (const look of Object.keys(LOOKS) as LookId[]) {
    const o = first(), scene = worldOf(id); installLook(o, look); o.lookChosen = true;
    expect(besideLook(scene, o, bandsOf(o))).toBeUndefined();
    if (look !== seenIn(scene)) expect(lookIn(scene, o, bandsOf(o), lookFor(o))).toBe(LOOKS[look]);
  }
  const film = { ...first(), filmDevice: 'portra' as const, lookChosen: true }; expect(besideLook(worldOf('mars-globe'), film, bandsOf(film))).toBeUndefined();
  const o = first(); installLook(o, 'world'); expect(worldMeter(null, lookIn(null, o, bandsOf(o), lookFor(o)), bandsOf(o))).toEqual([16, 1, 1, 10]);
  expect(besideLook(worldOf('mars-globe'), { ...first(), whiteBalance: 'kelvin', whiteKelvin: 4000 }, bandsOf(first()))!.white).toBe(4000);
});
it('leaves galaxies, nebulae and holes as they were, to the bit', () => {
  const o = first(),
    bands = bandsOf(o);
  expect(besideLook(null, o, bands)).toBeUndefined();
  expect(lookIn(null, o, bands, lookFor(o))).toBe(LOOKS.signature);
  expect(worldMeter(null, lookIn(null, o, bands, lookFor(o)), bands)).toEqual([0, 0, 0, 0]);
  const world = worldOf('two-suns'),
    hole: BodyScene = { ...world, spheres: [...world.spheres, { id: 'hole', position: [0, 0, 0], radiusM: 1e4, temperatureK: 0, hole: {} as never }] },
    sun: BodyScene = { ...world, spheres: world.spheres.filter(s => s.albedo === undefined) };
  for (const s of [hole, sun]) { expect(seenIn(s)).toBeUndefined(); expect(besideLook(s, o, bands)).toBeUndefined(); expect(lookIn(s, o, bands, lookFor(o))).toBe(LOOKS.signature); }
  // source: gallery rows in b89082df1, and graph/glare.ts for the share that the lens scatters
  const u = lookUniform(LOOKS.gallery, 500, 1);
  expect([...u.subarray(20)].every(x => x === 0)).toBe(true);
  expect([u[3], u[11], ...u.subarray(12, 19)].map(x => +x!.toFixed(6))).toEqual([1.75, +SCATTERED.toFixed(6), 1.5, 3, 2.4, .2, .7, .35, 5]);
  expect(lookLevel(o)).toEqual([.9, .072 ** (1 / 1.6), 2.5, 45]); expect(lookUniform(LOOKS.gallery, 500, 1, undefined, undefined)).toEqual(u);
});
it('goes over without a step from the galaxy to a world, and stays there on its ground', () => {
  const half = .55, high = .8, at = (far: number, off = 0) => worldShare([{ eyeKm: [far * Math.sin(off), 0, -far * Math.cos(off)], radiusKm: 6000 }], half, high);
  const way = Array.from({ length: 600 }, (_, i) => at(6000 * (1 + 1000 * .985 ** i)));
  expect(way[0]).toBe(0);
  expect(way.at(-1)).toBe(1);
  for (let i = 1; i < way.length; i++) expect(Math.abs(way[i]! - way[i - 1]!)).toBeLessThan(.05);
  expect(at(60000, 2)).toBe(0); expect(at(6010, 2)).toBe(1); expect(worldShare([], half, high)).toBe(0);
  // source: follow_light exponential time constant, 0.45 s
  let seen = 0,
    t = 0;
  for (; seen < 1 && t < 10; t += 1 / 60) {
    const share = 1 - Math.exp(-1 / 60 / .45), next = seen + (1 - seen) * share;
    expect(next - seen).toBeLessThan(.037);
    seen = Math.abs(next - 1) < .004 ? 1 : next;
  }
  expect(t).toBeGreaterThan(2.3); expect(t).toBeLessThan(2.7); expect(meter).toContain('abs(world_to-aim_world.x) < .004');
});

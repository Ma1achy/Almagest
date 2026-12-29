/** The films of the old programs that drew land, life and imagined worlds (graph/looks.ts `print`): their own raw light through the page's meter and film, against what their own code makes of it. */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import bins from '../../src/shaders/photometric/meter-bins.wgsl?raw';
import meter from '../../src/shaders/photometric/auto-exposure-hist.wgsl?raw';
import common from '../../src/shaders/photometric/look-common.wgsl?raw';
import shader from '../../src/shaders/photometric/sky-and-lensing/look.wgsl?raw';
import films from '../../src/shaders/photometric/sky-and-lensing/films.wgsl?raw';
import old from '../fixtures/old-film/prints.json';
import { LOOKS, LUMA, OLD_FILMS, type OldFilm, type OldFilmId } from '../../src/graph/looks';
import type { BodyScene } from '../../src/photometric/body/scene';
import { lookUniform } from '../../src/photometric/gpu/look';
import { systemOf } from '../../src/photometric/body/living/scenes';
import { besideLook, filmMeter, hereLight, type Here } from '../../src/photometric/observe/scene-exposure';
import { channelBands } from '../../src/photometric/spectra';
import { airTables, lightAt } from '../../src/photometric/body/air';
import { defaultSessionState } from '../../src/session/renderer-session';
import { LIVING_ALONE, livingPlace } from '../../src/flora/sites/all';
import { NAMED } from '../../src/ui/by-name';
import { livingPrint } from '../../src/ui/old-prints';

interface Print { id: string; film: OldFilmId; w: number; h: number; rgb: number[]; light?: number[]; picture: number[]; printed?: BodyScene['printed'] & { auto?: unknown; box?: number[] }; ev?: number }
const PRINTS = old.prints as unknown as Print[];
const take = (s: string, name: string) => { const i = s.indexOf(`fn ${name}(`), one = s.indexOf('\n', i); return s[one - 1] === '}' ? s.slice(i, one + 1) : s.slice(i, s.indexOf('\n}', i) + 3); };
const struct = common.slice(common.indexOf('struct LookUniform'), common.indexOf('\n}', common.indexOf('struct LookUniform')) + 2), screen = (x: number) => 255 * (x < .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
const IO = '@group(0) @binding(0) var<storage, read> given: array<f32>;\n@group(0) @binding(1) var<storage, read_write> out: array<f32>;\n', o = defaultSessionState(800, 500).obs, bands = { channels: channelBands(o), z: 0 };
/** Every pixel a block: the light the film takes as 1. */
function level(p: Print, u: Float32Array): number {
  const out = new Float32Array(1), n = p.w * p.h, y = Array.from({ length: n }, (_, i) => p.rgb[3 * i]! * LUMA[0] + p.rgb[3 * i + 1]! * LUMA[1] + p.rgb[3 * i + 2]! * LUMA[2]);
  const code = `${IO}struct Ae { world: vec4f, world_: vec4f, world_y: vec4f, world_at: vec4f, world_top: vec4f } var<private> u_ae: Ae; var<private> sh_counts: array<u32, 320>;
${['place_bin', 'world_bin', 'world_start', 'world_weight'].map(f => take(bins, f)).join('\n')}
${['place_share', 'place_mean', 'place_stops'].map(f => take(meter, f)).join('\n')}
fn four(i: u32) -> vec4f { return vec4f(given[i], given[i + 1u], given[i + 2u], given[i + 3u]); }
@compute @workgroup_size(1) fn main() { u_ae.world = four(0u); u_ae.world_ = four(4u); u_ae.world_at = four(12u); u_ae.world_top = four(16u);
  for (var i = 0u; i < ${n}u; i++) { let b = world_bin(given[20u + i] / u_ae.world.x); sh_counts[192u + b] += 1u; sh_counts[256u + b] += world_weight((vec2f(f32(i % ${p.w}u), f32(i / ${p.w}u)) + 0.5) / vec2f(${p.w}.0, ${p.h}.0)); }
  out[0] = u_ae.world.x * exp2(u_ae.world_.z * place_stops() + u_ae.world_.w); }`;
  expect(meter).toContain('u_ae.world.x*exp2(u_ae.world_.z*place_stops()+u_ae.world_.w)');
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [new Float32Array([...u, ...y]), out] });
  return out[0]!;
}
function film(u: Float32Array, rgb: number[]): number[] {
  const out = new Float32Array(rgb.length), code = `${struct}\n@group(0) @binding(0) var<uniform> look: LookUniform; @group(0) @binding(1) var<storage, read> light: array<f32>; @group(0) @binding(2) var<storage, read_write> out: array<f32>;
${films.slice(films.indexOf('const FILM_LUMA'))}
${['old_film', 'film_inside', 'curved_film', 'any_film'].map(f => take(shader, f)).join('\n')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = 3u * id.x; let y = by_night(any_film(vec3f(light[i], light[i + 1u], light[i + 2u]), look), look.q2.w); out[i] = y.x; out[i + 1u] = y.y; out[i + 2u] = y.z; }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [rgb.length / 3, 1, 1], { 0: { 0: u, 1: new Float32Array(rgb), 2: out } });
  return [...out].map(screen);
}
const grey = (v: number[]): number[] => { const y = v.reduce((t, x, i) => t + x * LUMA[i]!, 0); return v.map(x => x / y); };
it.each(PRINTS.map(p => [p.id, p] as const))('prints %s as its old program did', (_, p) => {
  // Its scene, with a card at the place that has the light the raw file says; the film's own gains are in our colours, the raw light is before them.
  const { auto, box, ...told } = p.printed ?? {}, scene: BodyScene = { ...systemOf('mars-globe')!, film: p.film, printed: { ...told, ...auto ? { auto: true as const } : {}, ...box ? { box: box as [number, number, number, number] } : {} } };
  const here: Here = { suns: [{ light: [1, 1, 1], sine: .6 }], sky: [.1, .1, .1] }, look = besideLook(scene, o, bands, here)!, u = filmMeter(scene, look, bands, here), kind = (OLD_FILMS[p.film] as OldFilm).print!.kind, L = p.light, lum = (v: number[]) => v.reduce((t, x, i) => t + x * LUMA[i]!, 0);
  const at = (OLD_FILMS[p.film] as OldFilm).here!, sun = L?.slice(0, 3) ?? [1, 1, 1], sky = L?.slice(3, 6) ?? [0, 0, 0], s = L?.[6] ?? 1; u[0] = kind === 'print' ? (lum(sun) * Math.max(s, at.floor) + lum(sky) * Math.PI) / Math.PI / 1.5 : lum(p.rgb.reduce((t, x, i) => { t[i % 3]! += x / (p.w * p.h); return t; }, [0, 0, 0]));
  const gain = kind === 'cine' ? grey([1.04, .999, .89]).map(x => 1 / x) : kind === 'photo' ? grey(L!).map(x => 1 / (1 + .75 * (x - 1))) : p.printed?.adapt ? grey(sun.map((x, i) => x * Math.max(s, .5) + sky[i]! * Math.PI)).map(x => x ** -p.printed!.adapt!) : [1, 1, 1];
  const dim = kind === 'photo' ? p.rgb.map((_, i) => { const n = Math.floor(i / 3), x = n % p.w - p.w / 2, y = Math.floor(n / p.w) - p.h / 2; return (1 + (x * x + y * y) * (36 / p.w / 28) ** 2) ** -.8; }) : null, lit = dim ? { ...p, rgb: p.rgb.map((x, i) => x * dim[i]!) } : p, one = p.ev === undefined ? level(lit, u) : 2 ** -p.ev, shown = film(lookUniform(LOOKS.gallery, 500, 1, undefined, look), lit.rgb.map((x, i) => x * gain[i % 3]! / one)), off = shown.map((x, i) => x - p.picture[i]!), rms = Math.sqrt(off.reduce((t, x) => t + x * x, 0) / off.length), mean = [0, 1, 2].map(c => off.filter((_, i) => i % 3 === c).reduce((t, x) => t + x, 0) * 3 / off.length);
  if (process.env.SHOW) console.log('PRINT', p.id, p.film, 'mean off', mean.map(x => x.toFixed(2)).join(' '), 'rms', rms.toFixed(2), 'greatest', Math.max(...off.map(Math.abs)).toFixed(1));
  mean.forEach(x => expect(Math.abs(x)).toBeLessThan(2.5)); expect(rms).toBeLessThan(2.6);
}, 60000);

it('prints the dark world as rock-world/film/develop.py does, a body of 3000 K white', () => {
  const light = [[.02, .02, .02], [.18, .18, .18], [1, 1, 1], [1.5, .3, .05], [.3, .1, .02], [6, 2, .4], [40, 20, 6], [300, 200, 120], [.05, .2, .4], [.6, .5, .4]], old = [[25.06, 25.06, 25.06], [115.28, 115.28, 115.28], [218.54, 218.54, 218.54], [231.22, 119.84, 56.76], [144.29, 90.32, 45.12], [254.81, 185.91, 130.53], [255, 223.82, 180.84], [255, 242.13, 210.55], [74.9, 124.86, 166.03], [190.06, 176.52, 161.3]];
  film(lookUniform(LOOKS.gallery, 500, 1, undefined, { ...LOOKS.world, film: 'rock-world' }), light.flat()).forEach((x, i) => expect(Math.abs(x - old.flat()[i]!), `${light[Math.floor(i / 3)]}`).toBeLessThan(.3));
  [.6276, 1, 2.1373].forEach((x, i) => expect(OLD_FILMS['rock-world'].tint[i]).toBeCloseTo(x, 3));
});
const all = NAMED.map(n => ({ id: n.id, make: () => n.make(0n) }));
it('counts the whole sun of the wild worlds, whose program had its height in it already', () => { for (const p of PRINTS.filter(x => x.film === 'wild-worlds')) expect(p.light![6], p.id).toBe(OLD_FILMS['wild-worlds'].here.sun); expect(PRINTS.filter(x => x.film === 'wild-worlds').map(x => x.id)).toEqual(['limn', 'salina']); });
it('opens every place by name in the film of its own old program', () => {
  const films: Record<string, OldFilmId> = { 'alien-hassock': 'studio-worlds', 'alien-hotplate': 'other-life', 'alien-plain': 'cinematic-light', 'alien-at-veil': 'cinematic-light', 'alien-limn': 'wild-worlds', 'alien-sel': 'living-ground', 'alien-rollers': 'living-ground', 'place-meadow': 'living-ground', 'place-l-taiga': 'living-ground', 'place-s-wood': 'living-ground-1', 'place-bog': 'cinematic-light', 'ground-mars': 'ground-close', 'ground-river-peat': 'living-ground-1', 'ground-valley': 'photo-real', 'ground-beech-wood': 'photo-real' };
  Object.assign(films, { 'alien-ember-eye': 'living-ground', 'alien-slag-stand': 'other-life', 'alien-latch-door': 'cinematic-light', 'alien-tool-yard': 'cinematic-light', 'alien-folk-attic': 'cinematic-light', 'alien-isle-storm': 'studio-worlds', 'alien-dark-1': 'rock-world', 'age-jehol-lake': 'cinematic-light', 'age-last-day': 'cinematic-light' });
  for (const [id, film] of Object.entries(films)) { const s = all.find(n => n.id === id)!.make(); expect(s.film, id).toBe(film); expect(s.seenIn, id).toBeUndefined(); expect(besideLook(s, o, bands), id).toBeDefined(); }
  for (const id of ['wet-world', 'dry-world', 'thick-world', 'giant-world']) expect([systemOf(id)!.film, systemOf(id)!.seenIn], id).toEqual([undefined, 'eye']);   // accepted as the page draws them, not in the film of their first pictures
  const of = (id: string) => all.find(n => n.id === id)!.make().printed; expect(of('alien-rimesun')).toEqual({ stops: 1.7, box: [.72, .02, .98, .3] }); expect(of('ground-mars')).toEqual({ stops: .1, adapt: .6 }); expect(of('place-l-day-moon')).toEqual({ auto: true, night: 1 }); expect(of('alien-vesper')).toEqual({ stops: -.3, adapt: .5, auto: true });
  // Peoples, tools and folk by the words their views gave the developing; ages by finals.txt; one exposure given outright by impact.sh.
  expect(of('alien-toll-town')).toEqual({ stops: 1.5, warm: .45, light: [1.9, .75, .12] }); expect(of('alien-weft-door')).toEqual({ stops: -.25, contrast: 1.75 }); expect(of('alien-tool-reef')).toEqual({ stops: -.9 }); expect(of('alien-slag-stand')).toEqual({ stops: -.35 }); expect(of('alien-moor-stand')).toEqual({ stops: -.05 }); expect(of('alien-isle-storm')).toEqual({ stops: -.9 });
  expect(of('alien-ember-eye')!.auto).toBe(true); expect(of('age-jehol-lake')).toEqual({ stops: 1.2 }); expect(all.find(n => n.id === 'age-last-day')!.make().exposed).toBeCloseTo(-.42, 2);
  // What the page keeps of the records of growing places is what they say.
  for (const id of LIVING_ALONE) { if (id === 'bog') continue; const { film, printed } = livingPrint(id), s = livingPlace(id).sky as Record<string, number | undefined>; expect(film, id).toBe(id.startsWith('s-') || id === 'autumn wood' ? 'living-ground-1' : 'living-ground'); expect([printed!.adapt ?? 0, printed!.night ?? 0], id).toEqual([s.adapt ?? 0, s.night ?? 0]); if (film === 'living-ground') expect(printed!.stops ?? 0, id).toBe(s.stops ?? 0); }
  // A light that does not depend on the picture: longday, 2^-7 of the raw light, whose star sends W a square metre and micrometre as a black body of 5800 K does.
  expect(all.find(n => n.id === 'alien-longday')!.make().exposed).toBeCloseTo(-7 + Math.log2(1.191043e8 / (.55 ** 5 * Math.expm1(14387.77 / (.55 * 5800))) * 7e-5 / Math.PI), 9);
}, 60000);
it('knows the light at the eye: that of the tables the picture is drawn with, and none of a sun under the horizon', () => {
  const s = systemOf('wet-world')!, w = s.spheres.find(x => x.id === 'world')!, air = airTables(w.air!, w.radiusM, w.gravity!, bands, [.1, .1, .1]), R = w.radiusM / 1e3, noon = lightAt(air, R, .002, 1), low = lightAt(air, R, .002, .1), night = lightAt(air, R, .002, -.2);
  for (const c of [0, 1, 2]) { expect(noon.sun[c]).toBeGreaterThan(.5); expect(noon.sun[c]).toBeLessThan(1); expect(noon.sky[c]).toBeGreaterThan(.01); expect(noon.sky[c]).toBeLessThan(.5); expect(low.sun[c]).toBeLessThan(noon.sun[c]!); expect(night.sun[c]).toBe(0); }
  // A low sun is red, the sky blue.
  expect(low.sun[0]! / low.sun[2]!).toBeGreaterThan(noon.sun[0]! / noon.sun[2]!); expect(noon.sky[2]).toBeGreaterThan(noon.sky[0]!);
  const sun = (el: number) => hereLight({ eyeKm: [0, R + .002, 0], radiusKm: R }, [{ eyeKm: [0, -1.5e8 * Math.sin(el), -1.5e8 * Math.cos(el)], radiusKm: 6.96e5, temperatureK: 5772 }], air, bands);
  expect(sun(.6).suns[0]!.sine).toBeCloseTo(Math.sin(.6), 6); const day = sun(.6), dusk = sun(-.2); expect(dusk.suns[0]!.light).toEqual([0, 0, 0]); expect(dusk.sky[1]).toBeLessThan(day.sky[1]!); expect(day.suns[0]!.light[1]).toBeGreaterThan(5 * day.sky[1]!);
  // Without air there is no sky, and the whole sun.
  const bare = hereLight({ eyeKm: [0, R + .002, 0], radiusKm: R }, [{ eyeKm: [0, -1.5e8, 0], radiusKm: 6.96e5, temperatureK: 5772 }], null, bands); expect(bare.sky).toEqual([0, 0, 0]); expect(bare.suns[0]!.light[1]).toBeGreaterThan(day.suns[0]!.light[1]!);
});

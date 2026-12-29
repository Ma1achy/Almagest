import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import common from '../../src/shaders/photometric/look-common.wgsl?raw';
import shader from '../../src/shaders/photometric/sky-and-lensing/look.wgsl?raw';
import old from '../fixtures/old-film/clouds.json';
import rays from '../fixtures/old-film/rays.json';
import { sharesOf } from '../../src/photometric/body/living/old-weather';
import { lookUniform } from '../../src/photometric/gpu/look';
import { expect, it } from 'vitest';
import { LOOKS, OLD_FILMS, lookMatrix } from '../../src/graph/looks';
import { FILM, sceneLevels, sceneLook } from '../../src/photometric/observe/scene-exposure';
import { systemOf } from '../../src/photometric/body/living/scenes';
import { EYE_WAVELENGTHS_UM } from '../../src/photometric/physics/cones';
import { radiance } from '../../src/photometric/body/planck';

const eye = { channels: EYE_WAVELENGTHS_UM.map((um): [number, number][] => [[um, 1]]), z: 0 }, screen = (x: number) => 255 * (x < .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
/** `look_output` of look.wgsl for grey light on a plain screen, black 0. */
const drawn = (x: number, k: number) => { const t = (Math.asinh(k * x) / Math.asinh(k)) ** LOOKS.eye.contrast; return .99 * t * (1 + t ** LOOKS.eye.shoulder) ** (-1 / LOOKS.eye.shoulder); };
it('lays the look over the film curve of the old pictures', () => {
  // The old star gives 133,100 lux: a white card has a pi-th of that in cd/m2.
  const old = (c: number) => 1 - Math.exp(-((133100 / Math.PI * 1.3 / 28000 * c) ** 1.38)), at = Array.from({ length: 60 }, (_, i) => .01 * 120 ** (i / 59)), off = at.map(c => screen(drawn(c / FILM.eye.white, FILM.eye.stretch)) - screen(old(c)));
  expect(Math.sqrt(off.reduce((s, x) => s + x * x, 0) / off.length)).toBeLessThan(2); expect(Math.max(...off.map(Math.abs))).toBeLessThan(6);
});
it('takes each old picture at its own exposure, in its own look alone', () => {
  const at = (id: string) => sceneLevels(systemOf(id), 'eye', eye)!.white, globe = at('globe-full'); expect(systemOf('low-orbit')!.exposed).toBe(.5); expect(systemOf('plane')!.exposed).toBe(.1);
  expect(globe / at('low-orbit')).toBeCloseTo(2 ** .5, 6); expect(globe / at('plane')).toBeCloseTo(2 ** .1, 6);
  expect(sceneLevels(systemOf('low-orbit'), 'gallery', eye)).toBeNull(); expect(sceneLevels(systemOf('wet-world'), 'eye', eye)).toBeNull(); expect(sceneLevels(null, 'eye', eye)).toBeNull();
});
it('has its white in the light that the trace gives a white card', () => {
  const s = systemOf('globe-full')!, sun = s.spheres[0]!, world = s.spheres[1]!, far = Math.hypot(...sun.position.map((x, i) => x - world.position[i]!)), middle = radiance(sun.temperatureK, EYE_WAVELENGTHS_UM[1], 0) * (sun.radiusM / far) ** 2 * (Math.PI / 648000) ** 2;
  // Brightness of the look is that of flat light at the middle cone, within a few per cent for a star near its white.
  const card = sceneLevels(s, 'eye', eye)!.white * OLD_FILMS['planet-clouds'].card / middle; expect(card).toBeGreaterThan(.9); expect(card).toBeLessThan(1.1);
});
it('shows a white card in its sun as white, in its own look alone, and leaves the look as it is', () => {
  const s = systemOf('low-orbit')!, look = sceneLook(s, LOOKS.eye, 'eye', eye)!; expect(s.white).toBe('star'); expect(systemOf('mars-orbit')!.white).toBeUndefined(); expect(LOOKS.eye.white).toBe(5600); expect(look).toEqual({ ...LOOKS.eye, white: look.white, film: OLD_FILMS['planet-clouds'], even: true });
  expect(sceneLook(s, LOOKS.gallery, 'gallery', eye)).toBe(LOOKS.gallery); expect(sceneLook(null, LOOKS.eye, 'eye', eye)).toBe(LOOKS.eye); expect(sceneLook(s, undefined, undefined, eye)).toBeUndefined();
  const card = (look.white as { card: [number, number, number] }).card, rgb = lookMatrix(look.white).map(r => r.reduce((t, v, c) => t + v * card[c]!, 0)); rgb.forEach(x => expect(x / rgb[0]!).toBeCloseTo(1, 9));
});
it('gives the light of the old rays the old program\'s own red, green and blue', () => {
  // Ten bands of light along 50 rays through the old low orbit, and what `draw` made of them; here by the shares of the march, our sun and this white.
  const card = (sceneLook(systemOf('low-orbit')!, LOOKS.eye, 'eye', eye)!.white as { card: [number, number, number] }).card, m = lookMatrix({ card }), shares = sharesOf(eye), of = (c: number[]) => m.map(r => r.reduce((t, v, i) => t + v * c[i]! * card[i]!, 0)), white = of([1, 1, 1])[1]!;
  const ours = [0, 0, 0], theirs = [0, 0, 0]; for (const [bands, rgb] of rays.rays as [number[], number[]][]) of(shares.map(s => s.reduce((t, w, l) => t + w * bands[l]!, 0))).forEach((x, i) => { ours[i]! += x / white; theirs[i]! += rgb[i]!; });
  ours.forEach((x, i) => expect(Math.abs(x / theirs[i]! - 1), `${i}`).toBeLessThan(.015));
});
it('shows brightness where the old program drew it, and a pixel\'s light elsewhere', () => {
  const f = 200 / Math.tan(Math.PI / 8), area = (206264.806 / f) ** 2, struct = common.slice(common.indexOf('struct LookUniform'), common.indexOf('\n}', common.indexOf('struct LookUniform')) + 2), i = common.indexOf('fn look_even(');
  const code = `${struct}\n@group(0) @binding(0) var<uniform> look: LookUniform; @group(0) @binding(1) var<storage, read_write> out: array<f32>;\n${common.slice(i, common.indexOf('\n}', i) + 2)}\n@compute @workgroup_size(1) fn main() { let s = vec2f(400.0, 250.0); out[0] = look_even(s * 0.5, s, ${area}, look); out[1] = look_even(vec2f(0.0, 125.0), s, ${area}, look); out[2] = look_even(vec2f(400.0, 0.0), s, ${area}, look); }`;
  const at = (look: Parameters<typeof lookUniform>[0]) => { const out = new Float32Array(3); new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: lookUniform(look, 250, 1), 1: out } }); return out; };
  // body/trace.wgsl gives a pixel its true part of the sky, one over the cube of the ray's length.
  for (const look of [sceneLook(systemOf('low-orbit')!, LOOKS.eye, 'eye', eye)!, { ...LOOKS.eye, even: true as const }]) { const out = at(look); expect(out[0]).toBeCloseTo(1, 6); expect(out[1]).toBeCloseTo((1 + Math.tan(Math.PI / 8) ** 2) ** 1.5, 4); expect(out[2]).toBeCloseTo((1 + (200 ** 2 + 125 ** 2) / f ** 2) ** 1.5, 4); }
  expect([...at(LOOKS.eye)]).toEqual([1, 1, 1]); expect(systemOf('mars-orbit')!.drew).toBeUndefined();
});
it('develops the old light into the old picture', () => {
  const take = (text: string, name: string) => { const i = text.indexOf(`fn ${name}(`); return text.slice(i, text.indexOf('\n}', i) + 2); }, struct = common.slice(common.indexOf('struct LookUniform'), common.indexOf('\n}', common.indexOf('struct LookUniform')) + 2);
  const code = `${struct}\n@group(0) @binding(0) var<uniform> look: LookUniform; @group(0) @binding(1) var<storage, read> light: array<f32>; @group(0) @binding(2) var<storage, read_write> out: array<f32>;
${take(shader, 'old_film')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = 3u * id.x; let y = old_film(vec3f(light[i], light[i + 1u], light[i + 2u]), look); out[i] = y.x; out[i + 1u] = y.y; out[i + 2u] = y.z; }`;
  for (const p of old.pictures) {
    const s = systemOf(p.scene)!, film = OLD_FILMS[s.film!], look = sceneLook(s, LOOKS.eye, 'eye', eye)!, n = p.light.length, out = new Float32Array(3 * n);
    // In the engine the unit makes a white card `card` at the picture's exposure; the old light is in cd/m2 and its card has 133,289 / pi of them.
    const unit = film.card * 2 ** s.exposed! / (133289 / Math.PI); new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: lookUniform(look, 400, 1), 1: new Float32Array(p.light.flat().map(x => x * unit)), 2: out } });
    const off = p.picture.flat().map((want, i) => screen(out[i]!) - want), rms = Math.sqrt(off.reduce((t, x) => t + x * x, 0) / off.length); if (process.env.SHOW) console.log('FILM', p.scene, 'rms', rms.toFixed(2), 'greatest', Math.max(...off.map(Math.abs)).toFixed(1));
    expect(rms, p.scene).toBeLessThan(1.2); expect(off.filter(x => Math.abs(x) > 2.5).length / off.length, p.scene).toBeLessThan(.02);
  }
});
it('holds the levels of an old picture by its own film', () => {
  const s = systemOf('low-orbit')!, plain = { ...s, film: undefined }; expect(sceneLevels(s, 'eye', eye)!.white / sceneLevels(plain, 'eye', eye)!.white).toBeCloseTo(1 / OLD_FILMS['planet-clouds'].card / FILM.eye.white, 6);
  const u = lookUniform(sceneLook(s, LOOKS.eye, 'eye', eye), 400, 1); expect(u[3]).toBe(3); expect(u[12]).toBeCloseTo(1.38, 6); expect(lookUniform(LOOKS.eye, 400, 1)[3]).toBeLessThan(2.5); expect([...lookUniform(LOOKS.eye, 400, 1).subarray(20)].every(x => x === 0)).toBe(true);
});

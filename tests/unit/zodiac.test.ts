// Dust between the planets (body/zodiac.ts, body/zodiac.wgsl): the Sun's own zodiacal light, other stars by their record, and nothing without one.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { bodyTraceCode } from '../../src/photometric/body/pass';
import { zodiLight, zodiTable, zodiWgsl, ZODI_CLOUDS, ZODI_HEAT, ZODI_ROWS, ZODI_STEPS, zodiacPart } from '../../src/photometric/body/zodiac';
import { AU_M, SUN_RADIUS_M, type BodyScene } from '../../src/photometric/body/scene';
import { radiance } from '../../src/photometric/body/planck';
import type { BodyFrame } from '../../src/photometric/body/frame';
import type { V3 } from '../../src/photometric/body/light';

const SR = (Math.PI / 648000) ** 2, bands = (um: number) => ({ channels: [0, 1, 2].map(() => [[um, 1]]) as [number, number][][], z: 0 });
const mag = (nmgyPerSr: number) => 22.5 - 2.5 * Math.log10(nmgyPerSr * SR);
/** A star at the middle, the eye at `eye` AU, looking along the scene's axes. */
function system(o: { radius?: number; kelvin?: number; level?: number; eye?: V3; um?: number } = {}) {
  const { radius = 1, kelvin = 5772, level = 1, eye = [1, 0, 0], um = .55 } = o;
  const scene = { spheres: [{ id: 'sun', position: [0, 0, 0], radiusM: radius * SUN_RADIUS_M, temperatureK: kelvin }], dust: [{ star: 'sun', level, pole: [0, 0, 1] }] } as unknown as BodyScene;
  const table = zodiTable(scene, { sourceRow: [0] } as unknown as BodyFrame, bands(um), v => v, p => p.map((x, i) => x / 1e3 - eye[i]! * AU_M / 1e3) as V3);
  const flux = Math.PI * radiance(kelvin, um) * (radius * SUN_RADIUS_M / AU_M) ** 2, sources = [{ flux: [flux, flux, flux] as V3, at: eye.map(x => -x) as V3 }];
  return { table, sources, see: (d: V3, far = 1e30, steps?: number) => zodiLight(table, d, far, sources, steps)[0] };
}
const at = (elongation: number): V3 => [-Math.cos(elongation * Math.PI / 180), Math.sin(elongation * Math.PI / 180), 0];

it('gives the Sun the sky that is seen from the Earth', () => {
  const s = system(), pole = s.see([0, 0, 1]);
  // Leinert+1998 table 17 (S10 units): the pole 60, 90 degrees from the Sun in the ecliptic 202, 60 degrees 394, opposite 180.
  expect(mag(pole)).toBeGreaterThan(23.1); expect(mag(pole)).toBeLessThan(23.5);
  for (const [e, ratio] of [[90, 202 / 60], [60, 394 / 60], [180, 180 / 60]] as const) { const r = s.see(at(e)) / pole; expect(r / ratio, `${e} degrees`).toBeGreaterThan(.7); expect(r / ratio, `${e} degrees`).toBeLessThan(1.45); }
  // Its heat at 12 um: about 12 MJy/sr at the pole, 30 at 90 degrees (DIRBE; Kelsall+1998 fig. 2, by eye).
  const heat = system({ um: 12 }), jy = (x: number) => x * 3.631e-12;
  expect(jy(heat.see([0, 0, 1]))).toBeGreaterThan(8); expect(jy(heat.see([0, 0, 1]))).toBeLessThan(16);
  expect(jy(heat.see(at(90)))).toBeGreaterThan(18); expect(jy(heat.see(at(90)))).toBeLessThan(40);
});
it('few steps are enough', () => {
  const s = system();
  for (const d of [[0, 0, 1], at(90), at(30), at(5), at(180), [.6, 0, .8]] as V3[]) expect(s.see(d) / s.see(d, 1e30, 2000), String(d)).toBeCloseTo(1, 1);
});
it('goes with the record: level, the star\'s light, what stands in the way', () => {
  const s = system(), d = at(70);
  expect(system({ level: 1000 }).see(d) / s.see(d)).toBeCloseTo(1000, 0);
  // A star of 16 times the light has the same sky from 4 times as far: its light there is the same, and so is the dust on the ray.
  expect(system({ radius: 4, eye: [4, 0, 0] }).see(d) / s.see(d)).toBeCloseTo(1, 1);
  expect(s.see(d, .3)).toBeLessThan(.6 * s.see(d)); expect(s.see(d, 1e-9) / s.see(d)).toBeLessThan(1e-6);
  expect(system({ eye: [40, 0, 0] }).see([0, 0, 1])).toBe(0);
});
it('is the same in the shader', () => {
  const text = zodiWgsl(), s = system({ level: 3, um: 4 }), light = text.slice(text.indexOf('const ZODI_HEAT'));
  expect(text).toContain(`ZODI_HEAT = ${ZODI_HEAT}u`); expect(text).toContain(`ZODI_STEPS = ${ZODI_STEPS}u`); expect(text).toContain(`ZODI_ROWS = ${ZODI_ROWS}u`); expect(text).not.toContain('PHASE_SUM = 0.0;');
  const rays = [[0, 0, 1], at(90), at(40), at(175)] as V3[];
  const run = new WgslExec(new WgslParser().parse(`const KM_PER_AU = 149597870.7;
    struct Ball { dir: vec3f, dist: f32, id: u32, p0: u32, p1: u32, p2: u32 } struct Source { flux: vec3f, body: u32 } struct View { balls: u32, a: u32, b: u32, c: u32 }
    @group(0) @binding(0) var<uniform> view: View; @group(0) @binding(1) var<storage, read> balls: array<Ball>; @group(0) @binding(2) var<storage, read> sources: array<Source>; @group(0) @binding(3) var<storage, read> pairs: array<vec4f>;
    @group(0) @binding(19) var<storage, read> zodi: array<vec4f>; @group(1) @binding(0) var<storage, read_write> io: array<vec4f>;
    ${light}
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3u) { let r = io[g.x]; io[g.x] = vec4f(zodi_light(r.xyz, r.w), 0.0); }`));
  const io = new Float32Array(rays.flatMap((d, i) => [...d, i === 3 ? 1.2e8 : 1e30])), ball = new Float32Array([-1, 0, 0, AU_M / 1e3, 0, 0, 0, 0]), source = new Float32Array([...s.sources[0]!.flux, 0]);
  run.dispatchWorkgroups('main', rays.length, { 0: { 0: new Uint32Array([1, 0, 0, 0]), 1: ball, 2: source, 3: new Float32Array(4), 19: s.table }, 1: [io] });
  rays.forEach((d, i) => expect(io[4 * i]! / s.see(d, i === 3 ? 1.2e8 / 149597870.7 : 1e30), String(d)).toBeCloseTo(1, 2));
});
it('is a part of the trace, and not in its text without a record', () => {
  expect(bodyTraceCode()).not.toMatch(/zodi/); expect(bodyTraceCode([zodiacPart])).toMatch(/light \+= free \* zodi_light/);
  expect(zodiWgsl()).toContain(`zodi: array<vec4f, ${1 + ZODI_CLOUDS * ZODI_ROWS}>`);
});

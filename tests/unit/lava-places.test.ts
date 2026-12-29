/** Light of melt as the engine keeps it (land-makers/lava-places/heat.ts): on the ground, in gas and in clots, against the old picture maker's own colours. */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mistWgsl from '../../src/shaders/photometric/body/mist.wgsl?raw';
import { hasCloud, pack } from '../../src/land-makers/cloud';
import { LAMP, heatOf, kelvinOf, lampOf } from '../../src/land-makers/lava-places/heat';
import { cool, glow, glowTable, skinT, spectrum } from '../../src/land-makers/planet-lava/thermal';
import { planck } from '../../src/land-makers/planet-surfaces/materials';
import { lightSlab, volume } from '../../src/land-makers/planet-lava/trace';
import { SiteCloud } from '../../src/photometric/body/cloud';
import { JET, meltsOf, streaks, WORDS } from '../../src/kinds/thrown-melt/index';

const body = (K: number) => spectrum(l => planck(l, K)), g = glowTable(), k = cool(), luma = (c: ArrayLike<number>) => 0.2627 * c[0]! + 0.678 * c[1]! + 0.0593 * c[2]!;
it('sends out of melt what the old picture had, crust and cracks together', () => {
  let worst = 0;
  for (const age of [0.1, 2, 20, 100, 400]) for (const crack of [0, 0.1, 0.5]) {
    const want = [0, 0, 0]; glow(g, skinT(k, age), want, 1 - crack); if (crack) glow(g, skinT(k, 8), want, crack);
    const h = heatOf(want), b = body(h.kelvin), got = b.map(x => (0.12 + 0.88 * h.share) * x); worst = Math.max(worst, Math.abs(luma(got) / luma(want) - 1));
  }
  console.log('melt off by at most', (100 * worst).toFixed(2), '%'); expect(worst).toBeLessThan(0.04);
});
it('keeps the light that falls on the ground in three bytes', () => {
  let worst = 0;
  for (const T of [900, 1100, 1400]) for (let s = 1e-10; s < 3; s *= 7) {
    const want = body(T).map(x => x * s), l = lampOf(want), v = 255 * l.much, hi = Math.round(v), lo = Math.round(255 * (v - hi + 0.5)), heat = Math.round(255 * l.heat) / 255;
    // As land.wgsl puts them together (lie_on, land_light).
    const much = hi / 255 + (lo / 255 - 0.50196) / 255, got = body(kelvinOf(heat)).map(x => x * Math.exp(30 * much - 26)); worst = Math.max(worst, Math.abs(luma(got) / luma(want) - 1));
  }
  console.log('light on the ground off by at most', (100 * worst).toFixed(2), '%'); expect(worst).toBeLessThan(0.02); expect(LAMP[0]).toEqual({ low: -26, span: 30 });
});
it('lights gas by melt as the old grid did, in the shader\'s own reading', () => {
  const v = volume(-20, -20, 0, 40, 40, 40, 2, 2, { alb: [0.93, 0.9, 0.86], sunG: 0.6 }); v.rho.fill(0.02); const e = [0, 0, 0]; glow(g, 1350, e);
  lightSlab({ v, L: Float32Array.from([5, 0, -1, 0, 0, 1, ...e.map(x => x * 30), 30]) }, 0, Math.ceil(v.nz / v.ls) + 1);
  const made = pack(v, 0, [0, 0], 6.4e6, l => lampOf(l, 1)), cloud = new SiteCloud(() => {}, true); (cloud as unknown as { made: unknown }).made = made;
  // One band at each wavelength of the old colours is enough to see that hue and strength come through.
  const um = [0.61, 0.55, 0.465], bands = { channels: um.map(x => [[x, 1]] as [number, number][]), z: 0 }; cloud.colour(bands); expect(cloud.version).toBe(1); cloud.colour(bands); expect(cloud.version).toBe(1);
  const forms = mistWgsl.slice(mistWgsl.indexOf('const MIST_FALL_STEPS'), mistWgsl.indexOf('// Depth of all mist')), rows = new Float32Array(4 + 64 * 24 + made.words.length + 3 & ~3), sag = (made.half[0] ** 2 + made.half[1] ** 2) / (2 * made.R);
  rows[0] = 1; rows.set([0, 0, 0, 4, made.half[0], made.half[1], made.half[2] + sag / 2, made.most, 1, 0, 0, made.half[2], 0, 1, 0, 0, 0, 0, 1, 1e4, 0, 0, -sag / 2, 1], 4); new Uint32Array(rows.buffer).set(made.words, 4 + 64 * 24);
  // At nodes of the grid: there the shader's own reading mixes nothing.
  const at = [[8, 10, 1], [10, 10, 3], [5, 3, 8]], points = at.map(([i, j, q]) => [i! * 4 - 20, j! * 4 - 20, q! * 4 - 20]), out = new Float32Array(4 * at.length), lx = Math.ceil(v.nx / v.ls) + 1, ly = Math.ceil(v.ny / v.ls) + 1;
  new WgslExec(new WgslParser().parse(`struct AirData { mist: vec4f, mists: array<vec4f, 384>, store: array<u32> }
struct Haze { light: vec3f, soft: vec3f, sharp: vec3f }
@group(0) @binding(0) var<storage, read> air: AirData;
@group(0) @binding(1) var<storage, read> at: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
${forms}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = vec4f(mist_store_lamp(mist_body(0u), at[id.x].xyz), 0.0); }`)).dispatchWorkgroups('main', [at.length, 1, 1], { 0: { 0: rows, 1: new Float32Array(points.flatMap(p => [...p, 0])), 2: out } });
  const f = new Float32Array(made.words.buffer, 4 * made.glow!);
  at.forEach(([i, j, q], n) => {
    const lit = v.lit.subarray(5 * ((q! * ly + j!) * lx + i!), 5 * ((q! * ly + j!) * lx + i!) + 3), l = lampOf(lit, 1), x = Math.min(l.heat * 63, 62.999), s = Math.floor(x), want = [0, 1, 2].map(c => Math.exp(f[3 * s + c]! * (1 - x + s) + f[3 * s + 3 + c]! * (x - s)) * Math.exp(48 * l.much - 44));
    // The heat found is that of the light: its colour in the old three bands comes back.
    const back = body(kelvinOf(l.heat, 1)).map(y => y * Math.exp(48 * l.much - 44)); expect(Math.abs(luma(back) / luma(lit) - 1)).toBeLessThan(0.03);
    want.forEach((w, c) => expect(out[4 * n + c]! / w, `node ${n} band ${c}`).toBeCloseTo(1, 1));
  });
});
it('knows its smoky places without making them', () => { expect(['lava-lake-night', 'lava-ash-night', 'lava-skylight-dusk', 'lava-fissure-dusk'].map(hasCloud)).toEqual([true, true, true, true]); expect(['lava-toes-dusk', 'lava-front-dusk', 'lava-plain-day'].map(hasCloud)).toEqual([false, false, false]); });
it('keeps every clot of a jet: place, size, flight, heat', () => {
  const [m] = meltsOf(JET), made = streaks(m!); expect(made.words.length).toBe(WORDS * m!.count); expect(made.index.length).toBe(6 * (m!.count + m!.wide)); expect(m!.kelvin).toBeGreaterThan(900); expect(m!.kelvin).toBeLessThan(1500);
  const f = new Float32Array(made.words.buffer); for (let i = 0; i < m!.count; i++) for (let a = 0; a < 3; a++) expect(Math.abs(f[WORDS * i + a]!)).toBeLessThanOrEqual(m!.half[a]!);
  expect(Math.max(...made.index)).toBeLessThan(16 * m!.count);
});

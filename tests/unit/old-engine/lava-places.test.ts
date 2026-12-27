import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mistWgsl from '../../../src/engine/body/shaders/mist.wgsl?raw';
import { pack } from '../../../src/makers/land/cloud';
import { lampOf } from '../../../src/makers/land/lava-places/heat';
import { glow, glowTable } from '../../../src/makers/land/planet-lava/thermal';
import { lightSlab, volume } from '../../../src/makers/land/planet-lava/trace';
import { SiteCloud } from '../../../src/engine/body/cloud';

const g = glowTable();
it('lights gas by melt as the old grid did, in the shader\'s own reading', () => {
  const v = volume(-20, -20, 0, 40, 40, 40, 2, 2, { alb: [0.93, 0.9, 0.86], sunG: 0.6 }); v.rho.fill(0.02); const e = [0, 0, 0]; glow(g, 1350, e);
  lightSlab({ v, L: Float32Array.from([5, 0, -1, 0, 0, 1, ...e.map(x => x * 30), 30]) }, 0, Math.ceil(v.nz / v.ls) + 1);
  const made = pack(v, 0, [0, 0], 6.4e6, l => lampOf(l, 1)), cloud = new SiteCloud(() => {}, true); (cloud as unknown as { made: unknown }).made = made;
  const um = [0.61, 0.55, 0.465], bands = { channels: um.map(x => [[x, 1]] as [number, number][]), z: 0 }; cloud.colour(bands); expect(cloud.version).toBe(1); cloud.colour(bands); expect(cloud.version).toBe(1);
  const forms = mistWgsl.slice(mistWgsl.indexOf('const MIST_FALL_STEPS'), mistWgsl.indexOf('// Depth of all mist')), rows = new Float32Array(4 + 64 * 24 + made.words.length + 3 & ~3), sag = (made.half[0] ** 2 + made.half[1] ** 2) / (2 * made.R);
  rows[0] = 1; rows.set([0, 0, 0, 4, made.half[0], made.half[1], made.half[2] + sag / 2, made.most, 1, 0, 0, made.half[2], 0, 1, 0, 0, 0, 0, 1, 1e4, 0, 0, -sag / 2, 1], 4); new Uint32Array(rows.buffer).set(made.words, 4 + 64 * 24);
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
    want.forEach((w, c) => expect(out[4 * n + c]! / w, `node ${n} band ${c}`).toBeCloseTo(1, 1));
  });
});

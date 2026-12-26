// What a smooth thing mirrors past the picture (surface/mirror.wgsl, mirror_open): the sky it faces or the world under it, each where it is. The shader's own text runs in the wgsl_reflect interpreter in a plain air.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mirrorWgsl from '../../../src/engine/surface/mirror.wgsl?raw';
import kindWgsl from '../../../src/engine/kind.wgsl?raw';
import { KINDS } from '../../../src/kinds/index';
import { lightCode, mirrorCode, panesCode } from '../../../src/engine/surface/pipes';

const text = mirrorWgsl.slice(mirrorWgsl.indexOf('// The world whose surface or air'), mirrorWgsl.indexOf('@compute @workgroup_size(8, 8) fn water_mirrors'));
/** A world of 1000 km under the eye, which is `high` km over it; `up` is the view's y turned round. Air, if any, sends 5 from every way and stops nothing. */
const seen = (rays: { way: number[]; told: number }[], high: number, air: boolean) => {
  const out = new Float32Array(4 * rays.length);
  new WgslExec(new WgslParser().parse(`struct Ball { dir: vec3f, dist: f32, radius: f32, star: f32, albedo: vec3f }
struct BodyPoint { body: u32, normal: vec3f, edge: f32, rise: f32 }
struct Lit { dir: vec3f, light: vec3f, whole: vec3f, soft: vec3f }
struct Haze { light: vec3f, soft: vec3f }
struct View { sources: u32 }
var<private> view: View;
@group(0) @binding(0) var<storage, read> balls: array<Ball>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
fn has_air(i: u32) -> bool { return ${air}; }
fn light_at(p: BodyPoint, k: u32) -> Lit { return Lit(vec3f(0.0, -1.0, 0.0), vec3f(3.0), vec3f(3.0), vec3f(3.0)); }
fn air_beam(h: f32, c: f32, r: f32) -> vec3f { return vec3f(1.0); }
fn air_sky(h: f32, c: f32) -> vec3f { return vec3f(5.0 * 3.14159265 / 3.0); }
fn air_on(b: Ball, eye: vec3f, d: vec3f, s: f32, e: f32) -> Haze { return Haze(select(vec3f(0.0), vec3f(5.0), e > 1e29), vec3f(1.0)); }
${text}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { view.sources = 1u; let g = given[id.x]; let way = normalize(g.xyz); out[id.x] = vec4f(mirror_open(vec3f(0.0, 0.0, -0.01), way, vec3f(0.0, 0.0, -1.0), vec3f(g.w), vec3f(1.0)), 1.0); }`))
    .dispatchWorkgroups('main', [rays.length, 1, 1], { 0: { 0: new Float32Array([0, 1, 0, 1000 + high, 1000, 0, 0, 0, .3, .2, .1, 0]), 1: new Float32Array(rays.flatMap(r => [...r.way, r.told])), 2: out } });
  return rays.map((_, i) => [...out.subarray(4 * i, 4 * i + 3)]);
};
describe('past the picture a smooth thing mirrors', () => {
  it('the sky above it and the sunlit ground under it, and black sky where there is no air', () => {
    const [up, down] = seen([{ way: [0, -1, .2], told: 1e3 }, { way: [0, 1, .2], told: 1e3 }], .002, true); expect(up![0]).toBeCloseTo(5, 3); expect(down![0]).toBeCloseTo(.3 * (3 + 5 * Math.PI) / Math.PI, 2); expect(down![2]! / down![0]!).toBeCloseTo(1 / 3, 3);
    const [black, lit] = seen([{ way: [0, -1, .2], told: 1e3 }, { way: [0, 1, .2], told: 1e3 }], .002, false); expect(black).toEqual([0, 0, 0]); expect(lit![0]).toBeCloseTo(.3 * 3 / Math.PI, 3);
  });
  it('less of both behind walls that hide its even sky', () => { const [open, shut] = seen([{ way: [0, -1, .2], told: 1e3 }, { way: [0, -1, .2], told: 0 }], .002, true); expect(open![0]).toBeGreaterThan(4); expect(shut![0]).toBe(0); });
  it('and says its share in each band in one word', () => {
    const out = new Float32Array(8); new WgslExec(new WgslParser().parse(`${kindWgsl.slice(kindWgsl.indexOf('fn pack_share('))}
@group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main() { out[0] = vec4f(unpack_share(pack_share(vec3f(1.0, 0.77, 0.34))), 0.0); out[1] = vec4f(f32(pack_share(vec3f(0.0)) != 0u)); }`)).dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: out } });
    [1, .77, .34].forEach((x, i) => expect(out[i]).toBeCloseTo(x, 2)); expect(out[4]).toBe(1);
  });
  it('is asked for by the kinds that may be smooth, and by no other text', () => {
    for (const k of KINDS) expect(lightCode(k).includes('gloss_way'), k.id).toBe(!!k.gpu.gloss); expect(KINDS.some(k => k.gpu.gloss && k.gpu.panes)).toBe(true);
    expect(mirrorCode()).not.toContain('mirror_tint'); expect(mirrorCode(true)).toContain('mirror_open(p, way, d'); expect(panesCode()).toContain('textureStore(tint');
  });
});

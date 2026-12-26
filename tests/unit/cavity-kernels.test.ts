// A cavity round the eye (the Local Bubble) is read by every kernel of the march: the plain samplers give what ks_prim's gives, with
// noise on, inside the cavity, in its wall and past its reach. So no ray needs ks_prim for a cavity alone.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { MARCH_WGSL } from '../../src/engine/volume/march-wgsl';
import { buildFixture, lcg } from './vt-fixture';
import { samplerSource } from './vt-sampler-source';

const PER = 24, N = 90;
function compare() {
  const fx = buildFixture(undefined, 1), at = fx.twin.atlas, dims = [at.c0.dims, at.c1.dims, at.c2.dims];
  // One made-up noise in the place of both readers of the field (they are the same sum, dust-field.wgsl; its hash and anchors need the card). It
  // depends on the footprint, as the real one does.
  let code = samplerSource(dims);
  const swap = (from: RegExp, to: string) => { if (!from.test(code)) throw Error(String(from)); code = code.replace(from, () => to); };
  swap(/fn dust_pair_drawn\([\s\S]*?\n\}/, `fn made_noise(at: vec3f, width: f32) -> vec2f {
  let soft = 1.0 / (1.0 + 30.0 * width);
  return vec2f(1.0 + 0.6 * soft * sin(9.0 * at.x + 2.0 * at.z) * cos(7.0 * at.y), 1.0 + 0.3 * soft * sin(3.0 * at.x - at.y));
}
fn dust_pair_drawn(rel: vec3f, footprint: vec2f, now: vec3f, inner: f32, stretch: f32) -> vec4f {
  let narrow = made_noise(rel, footprint.x);
  let broad = made_noise(rel, footprint.y);
  return vec4f(narrow.x, broad.x, narrow.y, broad.y);
}`);
  swap(/fn vt_dust_field\([^\n]*\}/, 'fn vt_dust_field(sys_row: u32, rel: vec3f, footprint: f32) -> vec2f { return made_noise(rel, footprint); }');
  const rnd = lcg(11), points = Array.from({ length: N }, (_, i) => {
    // Round the first cavity, the second, and anywhere in the disc.
    const c = [[0.3, 0.2, 0.01], [-1.2, -0.9, -0.01], [0, 0, 0]][i % 3]!, r = [0.7, 0.8, 5][i % 3]!;
    return { p: [c[0]! + r * (rnd() - 0.5), c[1]! + r * (rnd() - 0.5), c[2]! + 0.25 * (rnd() - 0.5)], d: [rnd() - 0.5, rnd() - 0.5, 0.4 * (rnd() - 0.5)], fp: 2e-4 + 0.02 * rnd() ** 3, len: 0.02 + 0.4 * rnd(), noise: i % 5 ? 1 : 0.4 };
  });
  const input = new Float32Array(points.flatMap(q => [...q.p, q.fp, ...q.d, q.len, q.noise, 0, 0, 0])), result = new Float32Array(N * PER).fill(NaN), frame = new Uint32Array(12);
  new Float32Array(frame.buffer).set(fx.twin.frame.pix, 4); frame[10] = 1;
  // No cloud has drawn gas in here (engine/volume/shaders/gather.wgsl, a part of the march and not of the sampler).
  code += `
struct GkMoved { p: vec3f, dense: f32, stretch: f32, inner: f32, by: vec3f }
fn gk_move(p0: vec3f, fp: f32) -> GkMoved { return GkMoved(p0, 1.0, 1.0, 0.0, vec3f(0.0)); }
fn gk_step(p: vec3f) -> f32 { return 1e30; }
const GK_INNER: f32 = 1.0;
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@group(0) @binding(1) var<storage, read> asked: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let q0 = asked[3u * id.x]; let q1 = asked[3u * id.x + 1u]; let b = ${PER}u * id.x;
  vt_noise = asked[3u * id.x + 2u].x;
  let here = (vt_systems[0].view_from_local * vec4f(q0.xyz, 1.0)).xyz;
  let way = (vt_systems[0].view_from_local * vec4f(q1.xyz, 0.0)).xyz;
  world_direction = way;
  vt_load(0u);
  let cell = vt_root_node(0u, q0.xyz);
  var none: VtPageCache; none.level_ok = 0x7FFFFFFF;
  let bits = VT_DUST | VT_GAMER | VT_NEB | VT_HI;
  let one = vec4u(0u); let nodes = vec4u(cell);
  let a = vt_sample_march(1u, one, nodes, here, q0.w, bits, none);
  result[b] = a.kd; result[b + 1u] = a.neb.x; result[b + 2u] = a.neb.y; result[b + 3u] = a.neb.z; result[b + 4u] = vt_smooth; result[b + 5u] = vt_strand;
  let c = vt_sample_dense(1u, one, nodes, here, q0.w, bits, none);
  result[b + 6u] = c.kd; result[b + 7u] = c.neb.x; result[b + 8u] = c.neb.y; result[b + 9u] = c.neb.z; result[b + 10u] = vt_smooth; result[b + 11u] = vt_strand;
  let e = vt_sample_dense1(0u, cell, here, q0.w, bits, none);
  result[b + 12u] = e.kd; result[b + 13u] = e.neb.x; result[b + 14u] = e.neb.y; result[b + 15u] = e.neb.z; result[b + 16u] = vt_smooth; result[b + 17u] = vt_strand;
  var ray: VtRay; ray.o = here; ray.d = way; ray.t0 = 0.0; ray.t1 = q1.w; ray.fp0 = q0.w; ray.fp_rate = 0.0; ray.jitter = 0.3;
  var s: VtSpan; s.t0 = 0.0; s.t1 = q1.w; s.n = 1u; s.node[0] = cell;
  let whole = vt_sheet_column(s, ray, 0.0, q1.w);
  result[b + 18u] = whole.x + whole.y + whole.z + whole.w; result[b + 19u] = vt_col.t_disc;
  result[b + 20u] = vt_sheet_column_dense1(0u, cell, here, way, q0.w, 0.0, 0.0, q1.w, 0.3); result[b + 21u] = vt_col.t_disc;
  let cav = vt_cavity(cell, q0.xyz);
  result[b + 22u] = cav.f; result[b + 23u] = cav.blend;
}`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', N, {
    0: [result, input],
    1: [fx.twin.systems.slice(), fx.twin.nodes.slice(), fx.prims.slice(), fx.tables.slice(), new Float32Array(4), new Float32Array(4 * 1029), frame,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, new Uint32Array(4),
      undefined, new Float32Array(4 * 770), new Float32Array(4), fx.twin.dustIr!.slice()],
    2: [at.c0.data.slice(), at.c1.data.slice(), at.c2.data.slice()],
  });
  return Array.from({ length: N }, (_, i) => [...result.slice(i * PER, (i + 1) * PER)]);
}

it('gives the same dust, light and columns by the plain samplers as by that of ks_prim, inside a cavity and out', () => {
  const rows = compare(), names = ['dust', 'young gas', 'thin gas', '21 cm', 'smooth dust', 'strand'], same = (a: number, b: number, what: string) => expect(Math.abs(a - b), `${what}: ${a} and ${b}`).toBeLessThanOrEqual(1e-5 * Math.abs(a) + 1e-9);
  const sums = [0, 0, 0];
  rows.forEach((r, i) => {
    names.forEach((n, k) => { same(r[k]!, r[6 + k]!, `${n} of place ${i}, dense`); same(r[k]!, r[12 + k]!, `${n} of place ${i}, dense1`); });
    same(r[18]!, r[20]!, `column ${i}`); same(r[19]!, r[21]!, `where column ${i} lies`);
    [0, 6, 12].forEach((k, j) => { sums[j]! += r[k]!; });
  });
  expect(sums[0]).toBeGreaterThan(0); same(sums[0]!, sums[1]!, 'sum, dense'); same(sums[0]!, sums[2]!, 'sum, dense1');
  // The places reach every part of a cavity, and the noise is on.
  expect(rows.filter(r => r[22]! < 0.2).length).toBeGreaterThan(5); expect(rows.filter(r => r[23]! > 0 && r[23]! < 1).length).toBeGreaterThan(5); expect(rows.filter(r => r[23] === 0).length).toBeGreaterThan(10);
  expect(rows.filter(r => Math.abs(r[5]! - 1) > 0.01).length).toBeGreaterThan(N / 2);
}, 120000);

it('sends no ray to ks_prim for a cavity', () => {
  const sorter = /fn ks_node_asks\([\s\S]*?\n\}/.exec(MARCH_WGSL)![0];
  expect(sorter).toMatch(/if \(kind == VT_PRIM_CAVITY\) \{ continue; \}/);
});

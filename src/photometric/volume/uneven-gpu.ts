/**
 * The table of an uneven galaxy (physics/gas/uneven.ts) on its gas maps and its star map. Both are made once a galaxy; this
 * takes the place of one copy there and adds one read to the other. An even galaxy never makes these pipelines.
 */
import { computePipeline, perDevice } from '../gpu/pipelines';
import { UNEVEN_PHI, UNEVEN_R, UNEVEN_REACH, type UnevenTable } from '../physics/gas/uneven';

const READ = /* wgsl */`
const UN_R: f32 = ${UNEVEN_R}.0;
const UN_PHI: f32 = ${UNEVEN_PHI}.0;
const UN_REACH: f32 = ${UNEVEN_REACH}.0;
// The table of galaxy k at p (its own frame): factors on gas and on starlight, height of the cold layer, factor on births.
fn un_cell(k: u32, i: u32, j: u32) -> vec4f { return uneven[k * UN_STRIDE + i * ${UNEVEN_PHI}u + j]; }
fn un_at(k: u32, p: vec2f) -> vec4f {
  let u = clamp(length(p) / UN_REACH * UN_R - 0.5, 0.0, UN_R - 1.001);
  let v = (atan2(p.y, p.x) / 6.283185307 + 1.0) * UN_PHI - 0.5;
  let i = u32(u); let j = u32(v);
  let a = j % ${UNEVEN_PHI}u; let b = (j + 1u) % ${UNEVEN_PHI}u;
  return mix(mix(un_cell(k, i, a), un_cell(k, i, b), fract(v)), mix(un_cell(k, i + 1u, a), un_cell(k, i + 1u, b), fract(v)), fract(u));
}
// Where the disc's own centre lies at that radius.
fn un_shift(k: u32, r: f32) -> vec2f {
  let u = clamp(r / UN_REACH * UN_R - 0.5, 0.0, UN_R - 1.001);
  let o = k * UN_STRIDE + ${UNEVEN_R * UNEVEN_PHI}u; let i = u32(u);
  return mix(uneven[o + i].xy, uneven[o + i + 1u].xy, fract(u));
}
const UN_STRIDE: u32 = ${UNEVEN_R * UNEVEN_PHI + UNEVEN_R}u;
`;
export const UNEVEN_FLOATS = 4 * (UNEVEN_R * UNEVEN_PHI + UNEVEN_R);
const EVEN = (() => { const out = new Float32Array(UNEVEN_FLOATS); for (let i = 0; i < UNEVEN_R * UNEVEN_PHI; i++) out.set([1, 1, 0, 1], 4 * i); return out; })();
export function unevenRows(t: UnevenTable | null | undefined): Float32Array<ArrayBuffer> {
  if (!t) return EVEN;
  const out = new Float32Array(UNEVEN_FLOATS);
  out.set(t.cells);
  for (let i = 0; i < UNEVEN_R; i++) out.set(t.shift.subarray(2 * i, 2 * i + 2), 4 * (UNEVEN_R * UNEVEN_PHI + i));
  return out;
}

/** Copies the builder's maps into the march's first level as COPY of gas.ts does, on the way through the table. One workgroup a ring. */
export const UNEVEN_GAS_WGSL = /* wgsl */`
@group(0) @binding(0) var map_in: texture_2d<f32>;
@group(0) @binding(1) var aux_in: texture_2d<f32>;
@group(0) @binding(2) var map_out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var aux_out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<storage, read> uneven: array<vec4f>;
// Radius (scene units) and azimuth of each row of the maps.
@group(0) @binding(5) var<storage, read> rows: array<vec4f>;
${READ}
var<workgroup> was: array<array<vec4f, 2>, 128>;
var<workgroup> now: array<array<vec4f, 2>, 128>;
var<workgroup> keep: array<vec4f, 2>;
struct Gas { map: vec4f, aux: vec4f }
fn load(i: i32, phi: f32) -> Gas {
  let n = i32(textureDimensions(map_in).y);
  let v = fract((phi - rows[i].y) / 6.283185307) * f32(n) - 0.5;
  let j = i32(floor(v)); let a = (j + n) % n; let b = (j + 1) % n;
  return Gas(mix(textureLoad(map_in, vec2i(i, a), 0), textureLoad(map_in, vec2i(i, b), 0), v - floor(v)),
    mix(textureLoad(aux_in, vec2i(i, a), 0), textureLoad(aux_in, vec2i(i, b), 0), v - floor(v)));
}
// Gas at a place: the even disc's, read as far from its own centre there as the place is, times the table.
fn moved(row: i32, phi: f32) -> Gas {
  let r = rows[row].x;
  let p = r * vec2f(cos(phi), sin(phi));
  let q = p - un_shift(0u, r);
  let last = i32(textureDimensions(map_in).x) - 1;
  let span = log(rows[last].x / rows[0].x);
  let u = clamp(log(max(length(q), 1e-9) / rows[0].x) / span * f32(last), 0.0, f32(last) - 0.001);
  let i = i32(u); let f = u - f32(i);
  let angle = atan2(q.y, q.x);
  let a = load(i, angle); let b = load(i + 1, angle);
  let w = un_at(0u, p);
  let map = mix(a.map, b.map, f) * w.x;
  let aux = mix(a.aux, b.aux, f);
  return Gas(map, vec4f(aux.x + w.z, aux.y * mix(1.0, w.w, 0.5), aux.z * w.w, aux.w * w.x));
}
@compute @workgroup_size(128)
fn main(@builtin(workgroup_id) id: vec3u, @builtin(local_invocation_index) t: u32) {
  let n = textureDimensions(map_in).y;
  let row = i32(id.x);
  if (id.x >= textureDimensions(map_in).x) { return; }
  var a: array<vec4f, 2>; var b: array<vec4f, 2>;
  for (var j = t; j < n; j += 128u) {
    let phi = 6.283185307 * (f32(j) + 0.5) / f32(n) + rows[row].y;
    let old = load(row, phi); let g = moved(row, phi);
    a[0] += old.map; a[1] += old.aux; b[0] += g.map; b[1] += g.aux;
  }
  was[t] = a; now[t] = b;
  workgroupBarrier();
  for (var d = 64u; d > 0u; d >>= 1u) {
    if (t < d) { for (var c = 0; c < 2; c++) { was[t][c] += was[t + d][c]; now[t][c] += now[t + d][c]; } }
    workgroupBarrier();
  }
  if (t == 0u) { for (var c = 0; c < 2; c++) { keep[c] = select(vec4f(1.0), was[0][c] / max(now[0][c], vec4f(1e-30)), now[0][c] > vec4f(1e-30)); } }
  workgroupBarrier();
  // Every ring keeps its gas. Beyond a map's edge there is none to give, so no more than a doubling.
  let map_k = min(keep[0], vec4f(2.0)); let aux_k = min(keep[1], vec4f(2.0));
  for (var j = t; j < n; j += 128u) {
    let phi = 6.283185307 * (f32(j) + 0.5) / f32(n) + rows[row].y;
    let g = moved(row, phi);
    textureStore(map_out, vec2u(id.x, j), g.map * map_k);
    textureStore(aux_out, vec2u(id.x, j), vec4f(g.aux.x, g.aux.yzw * aux_k.yzw));
  }
}`;
export const unevenGasPipe = perDevice((device: GPUDevice) => computePipeline(device, 'uneven gas', { layout: 'auto',
  compute: { module: device.createShaderModule({ code: UNEVEN_GAS_WGSL, label: 'uneven gas' }), entryPoint: 'main' } }));

/** stellar-source.wgsl with the older stars' map read through the table. The young stars' places have moved already (procedural.ts). */
export function withUneven(source: string): string {
  const from = '  let disc = stellar_disc_surface(p);\n';
  if (source.split(from).length !== 2) throw new Error('The star map lost the place of its uneven disc');
  return `${source.replace(from, '  let disc = stellar_disc_surface(p - un_shift(gid.z, length(p))) * un_at(gid.z, p).y;\n')}
@group(0) @binding(6) var<storage, read> uneven: array<vec4f>;
${READ}`;
}

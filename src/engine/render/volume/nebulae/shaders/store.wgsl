// #import ../../galaxies/shaders/record.wgsl
// #import ../../../../../core/math/integration/erf.wgsl

// rows of DARK_CLOUDS: written by tools/build/rows/write.mjs, do not edit
const DARK_CLOUDS_ROWS: u32 = 5u;
const DARK_CLOUDS_COUNTS: u32 = 0u;  // nebulae, first, reach
const DARK_CLOUDS_KEEPS: u32 = 1u;  // 4 rows
// end of the rows of DARK_CLOUDS
// rows of NEBULA: written by tools/build/rows/write.mjs, do not edit
const NEBULA_ROWS: u32 = 16u;
const NEBULA_PLACE: u32 = 0u;  // x, y, z, reach
const NEBULA_WHAT: u32 = 1u;  // map, form, stir, eddies
const NEBULA_SIZE: u32 = 2u;  // unit, least, most, radiusPc
const NEBULA_SHAPE: u32 = 3u;  // n, second, third, fourth
const NEBULA_MORE: u32 = 4u;  // phaseX, phaseY, phaseZ, behind
const NEBULA_OWN: u32 = 5u;  // x, y, z, along
const NEBULA_CLOUD: u32 = 6u;  // x, y, z, sigma
const NEBULA_GIANT: u32 = 7u;  // x, y, z, wide
const NEBULA_GROUPS: u32 = 8u;  // 6 rows
const NEBULA_GRAINS: u32 = 14u;  // r, g, b
const NEBULA_SCATTERS: u32 = 15u;  // r, g, b, asymmetry
// end of the rows of NEBULA

const NEB_PIECES: u32 = 4u;
const NEB_SHAPE_PX: f32 = 3.0;
const NEB_STIR_N: u32 = 64u;
const NEB_HOT: u32 = 4u;
const NEB_WIND: u32 = 5u;
struct NebPieces { from_m: f32, to_m: f32, count: u32, lit: u32, emission: array<vec3f, NEB_PIECES>, extinction: array<vec3f, NEB_PIECES> }

// source: cloud/pillars tools/nebular/craft/march.ts, each ray begins with a step of its own length, so that steps draw no lines
var<private> neb_draw: f32 = 0.5;
var<private> neb_gas_share: f32 = 0.1;
fn neb_row(off: u32, row: u32) -> vec4f { return volume_store[off + row]; }
fn neb_group(off: u32, group: u32) -> vec3f { return volume_store[off + NEBULA_GROUPS + group].xyz; }
fn neb_colour(off: u32, light: vec4f) -> vec3f {
  return neb_group(off, 0u) * light.x + neb_group(off, 1u) * light.y + neb_group(off, 2u) * light.z + neb_group(off, 3u) * light.w;
}
fn neb_texel(at: u32) -> vec4f {
  let pair = bitcast<vec4u>(volume_store[at >> 1u]);
  let words = select(pair.xy, pair.zw, (at & 1u) == 1u);
  return vec4f(unpack2x16float(words.x), unpack2x16float(words.y));
}
struct NebPair { a: vec4f, b: vec4f }
// source: OURS, two texels stand in one row of the store, so that two beside each other are read at once wherever the first is even
fn neb_pair(at: u32) -> NebPair {
  let row = bitcast<vec4u>(volume_store[at >> 1u]);
  let b = vec4f(unpack2x16float(row.z), unpack2x16float(row.w));
  if ((at & 1u) == 1u) { return NebPair(b, neb_texel(at + 1u)); }
  return NebPair(vec4f(unpack2x16float(row.x), unpack2x16float(row.y)), b);
}
fn neb_oct(d: vec3f) -> vec2f {
  let q = d.xy / max(abs(d.x) + abs(d.y) + abs(d.z), 1e-30);
  let s = select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0));
  return 0.5 * select((1.0 - abs(q.yx)) * s, q, d.z >= 0.0) + 0.5;
}
fn neb_flat(base: u32, width: u32, x: f32, y: f32) -> vec4f {
  let i = u32(max(floor(x), 0.0));
  let j = u32(max(floor(y), 0.0));
  let u = x - floor(x);
  let v = y - floor(y);
  let at = base + j * width + i;
  let low = neb_pair(at);
  let high = neb_pair(at + width);
  return mix(mix(low.a, low.b, u), mix(high.a, high.b, u), v);
}
fn neb_stir(base: u32, u: vec3f, layer: u32) -> vec4f {
  let p = fract(u) * f32(NEB_STIR_N);
  let cell = vec3u(floor(p)) & vec3u(NEB_STIR_N - 1u);
  let f = p - floor(p);
  let first = base + layer * NEB_STIR_N * NEB_STIR_N * NEB_STIR_N;
  var sum = vec4f(0.0);
  let wraps = cell.x == NEB_STIR_N - 1u;
  for (var q = 0u; q < 4u; q++) {
    let step = vec2u(q & 1u, q >> 1u);
    let at = (cell.yz + step) & vec2u(NEB_STIR_N - 1u);
    let w = select(1.0 - f.yz, f.yz, step == vec2u(1u));
    let row = first + NEB_STIR_N * (at.x + NEB_STIR_N * at.y);
    var pair = neb_pair(row + cell.x);
    if (wraps) { pair.b = neb_texel(row); }
    sum += w.x * w.y * mix(pair.a, pair.b, f.x);
  }
  return sum;
}
fn neb_begin(from_m: f32, to_m: f32, count: u32) -> NebPieces {
  var ray: NebPieces;
  ray.count = count;
  ray.from_m = from_m;
  ray.to_m = to_m;
  ray.lit = select(0u, 1u, to_m > from_m);
  return ray;
}
fn neb_cdf(x: f32, width: f32) -> f32 { return 0.5 + 0.5 * erf(x / (1.414213562 * width)); }
// source: the chord of a ball of even light, whose whole is one.
fn neb_ball(near2: f32) -> f32 { return 2.0 * sqrt(max(0.0, 1.0 - near2)) / 4.18879020; }
// source: good-march dust-volume-march.wgsl b_self, mean of exp(-kx) over a step.
fn galStepMean(x: vec3f) -> vec3f {
  let small = vec3f(1.0) - 0.5 * x + x * x * 0.16666667;
  return select((vec3f(1.0) - exp(-min(x, vec3f(60.0)))) / max(x, vec3f(1e-4)), small, x < vec3f(1e-3));
}

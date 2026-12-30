@group(0) @binding(8) var<storage, read> neb_store: array<vec2u>;

const NEB_PIECES: u32 = 4u;
const NEB_SHAPE_PX: f32 = 3.0;
const NEB_STIR_N: u32 = 64u;
// source: engine/render/volume/nebulae/pack.ts
const NEB_ROWS: u32 = 14u;
const NEB_PLACE: u32 = 0u;
const NEB_WHAT: u32 = 1u;
const NEB_SIZE: u32 = 2u;
const NEB_FORM: u32 = 3u;
const NEB_MORE: u32 = 4u;
const NEB_DUST: u32 = 5u;
const NEB_GROUPS: u32 = 6u;
const NEB_HOT: u32 = 4u;
const NEB_WIND: u32 = 5u;
const NEB_GRAINS: u32 = 12u;
const NEB_SCATTERS: u32 = 13u;

// source: e0d9805e3 kinds/remnant/march.wgsl rm_reach2, a blurred light ends 5.5 of its widths ray
const NEB_BLUR2: f32 = 30.25;
struct NebPieces { from_m: f32, to_m: f32, count: u32, lit: u32, emission: array<vec3f, NEB_PIECES>, extinction: array<vec3f, NEB_PIECES> }

fn neb_row(off: u32, row: u32) -> vec4f { return prim_data[off + row]; }
fn neb_group(off: u32, group: u32) -> vec3f { return prim_data[off + NEB_GROUPS + group].xyz; }
fn neb_colour(off: u32, light: vec4f) -> vec3f {
  return neb_group(off, 0u) * light.x + neb_group(off, 1u) * light.y + neb_group(off, 2u) * light.z + neb_group(off, 3u) * light.w;
}
fn neb_texel(at: u32) -> vec4f {
  let words = neb_store[at];
  return vec4f(unpack2x16float(words.x), unpack2x16float(words.y));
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
  return mix(mix(neb_texel(at), neb_texel(at + 1u), u), mix(neb_texel(at + width), neb_texel(at + width + 1u), u), v);
}
fn neb_stir(base: u32, u: vec3f, layer: u32) -> vec4f {
  let p = fract(u) * f32(NEB_STIR_N);
  let cell = vec3u(floor(p));
  let f = p - floor(p);
  let first = base + layer * NEB_STIR_N * NEB_STIR_N * NEB_STIR_N;
  var sum = vec4f(0.0);
  for (var q = 0u; q < 8u; q++) {
    let step = vec3u(q & 1u, (q >> 1u) & 1u, q >> 2u);
    let at = (cell + step) & vec3u(NEB_STIR_N - 1u);
    let w = select(1.0 - f, f, step == vec3u(1u));
    sum += w.x * w.y * w.z * neb_texel(first + at.x + NEB_STIR_N * (at.y + NEB_STIR_N * at.z));
  }
  return sum;
}
fn neb_edge(ray: NebPieces, k: u32) -> f32 { return ray.from_m + f32(k) * ((ray.to_m - ray.from_m) / f32(ray.count)); }
fn neb_begin(from_m: f32, to_m: f32, count: u32) -> NebPieces {
  var ray: NebPieces;
  ray.count = count;
  ray.from_m = from_m;
  ray.to_m = to_m;
  ray.lit = select(0u, 1u, to_m > from_m);
  return ray;
}
fn neb_cdf(x: f32, width: f32) -> f32 { return 0.5 + 0.5 * erf(x / (1.414213562 * width)); }

// #import ../../../../core/random/lattice.wgsl
// #import ../../shaders/phase.wgsl
// #import ../march/types.wgsl
// source: cloud/planet-clouds-4 clouds.rs, grow.rs, fog.rs, relief.rs, sunvol.rs, render.rs; km

struct VolumeSkySample {
  drops: f32,
  ice: f32,
  rain: f32,
  tx: f32,
  grown: bool,
  c: array<f32, 24>,
}

struct VolumeSkyStep {
  dt: f32,
  inn: f32,
  gap: f32,
  lid: f32,
  way: f32,
  clearLeap: f32,
  fogStride: f32,
  tx: f32,
  hard: bool,
  deck: bool,
  misty: bool,
  c: array<f32, 24>,
}

const CLOUD_PAGES: u32 = 2u;
const CLOUD_WORDS: u32 = 8u;
const CLOUD_VOXS: u32 = 2u;
const CLOUD_VOLS: u32 = 2u;
const CLOUD_FOG_NL: u32 = 9u;
const CLOUD_FOG_BK: u32 = 8u;
const CLOUD_PI: f32 = 3.14159265;
const CLOUD_CFG_STRIDE: u32 = 124u;

// #import ./bindings.wgsl

fn cl_v4(base: u32, slot: u32) -> vec4f { return cl_config(base + slot); }
fn cl_u4(base: u32, slot: u32) -> vec4u { return bitcast<vec4u>(cl_config(base + slot)); }
fn cl_i4(base: u32, slot: u32) -> vec4i { return bitcast<vec4i>(cl_config(base + slot)); }

fn cl_r(base: u32) -> f32 { return cl_v4(base, 0u).x; }
fn cl_top(base: u32) -> f32 { return cl_v4(base, 0u).y; }
fn cl_gone(base: u32) -> f32 { return cl_v4(base, 0u).z; }
fn cl_quality(base: u32) -> f32 { return cl_v4(base, 0u).w; }
fn cl_counts(base: u32) -> vec4u { return cl_u4(base, 1u); }
fn cl_flags(base: u32) -> vec4u { return cl_u4(base, 2u); }
fn cl_star(base: u32) -> vec3f { return cl_v4(base, 123u).xyz; }

fn cl_sm(a: f32, b: f32, x: f32) -> f32 {
  let t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

fn cl_height(base: u32, p: vec3f) -> f32 {
  let r = cl_r(base);
  let q = dot(p.xy, p.xy) + p.z * (p.z + 2.0 * r);
  return q / (sqrt(max(q + r * r, 1.0)) + r);
}

fn cl_up(base: u32, p: vec3f) -> vec3f {
  return normalize(vec3f(p.xy, p.z + cl_r(base)));
}

fn cl_on_body(base: u32, v: vec3f) -> vec3f {
  return cl_v4(base, 3u).xyz * v.x + cl_v4(base, 4u).xyz * v.y + cl_v4(base, 5u).xyz * v.z;
}

fn cl_off_body(base: u32, v: vec3f) -> vec3f {
  return vec3f(dot(cl_v4(base, 3u).xyz, v), dot(cl_v4(base, 4u).xyz, v), dot(cl_v4(base, 5u).xyz, v));
}

fn cl_east(base: u32, up: vec3f) -> vec3f {
  let b = cl_on_body(base, up);
  let r = max(length(b.xy), 1e-9);
  return cl_off_body(base, vec3f(-b.y / r, b.x / r, 0.0));
}

fn cl_cdf(x: f32) -> f32 {
  return 1.0 / (1.0 + exp(-1.5976 * x - 0.07056 * x * x * x));
}

// source: OURS, whether a place of rank 0 to 1 is among the share that is left. The whole keeps its share, and is even as far as its parts are too fine to see
fn cl_torn(share: f32, rank: f32, unseen: f32) -> f32 {
  let edge = clamp(min(share, 1.0 - share), 1e-4, 0.07);
  return mix(cl_sm(-edge, edge, share - 1.0 + rank), share, unseen);
}

fn cl_hash(x: i32, y: i32, z: i32, s: u32) -> u32 {
  return lattice_weather(u32(x), u32(y), u32(z), s);
}

fn cl_g3(h: u32, v: vec3f) -> f32 {
  return dot(
    vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) * (2.0 / 1023.0) - 1.0,
    v,
  );
}

fn cl_cube(k: u32) -> vec3i {
  return vec3i(vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u));
}

fn cl_corner(i: vec3i, o: vec3i, v: vec3f, s: u32) -> f32 {
  let c = i + o;
  return cl_g3(cl_hash(c.x, c.y, c.z, s), v - vec3f(o));
}

fn cl_noise_at(i: vec3i, v: vec3f, s: u32) -> f32 {
  let w = v * v * v * (v * (v * 6.0 - 15.0) + 10.0);
  var at: array<f32, 8>;
  for (var k = 0u; k < 8u; k++) { at[k] = cl_corner(i, cl_cube(k), v, s); }
  let a = mix(at[0], at[1], w.x);
  let b = mix(at[2], at[3], w.x);
  let c = mix(at[4], at[5], w.x);
  let d = mix(at[6], at[7], w.x);
  return 3.52 * mix(mix(a, b, w.y), mix(c, d, w.y), w.z);
}

fn cl_noise(p: vec3f, s: u32) -> f32 {
  let f = floor(p);
  return cl_noise_at(vec3i(f), p - f, s);
}

fn cl_fbm(p: vec3f, top: f32, bot: f32, foot: f32, h: f32, seed: u32) -> f32 {
  var sc = top;
  var am = 1.0;
  var sum = 0.0;
  var tot = 0.0;
  for (var i = 0u; i < 16u; i++) {
    if (sc < bot) { break; }
    let fade = clamp((sc / foot - 1.6) / 1.6, 0.0, 1.0);
    tot += am * am;
    if (fade > 0.0) {
      let fi = f32(i);
      sum += am * fade * cl_noise(p / sc + vec3f(17.3 * fi, -9.1 * fi, 4.7 * fi), seed + i * 131u);
    }
    sc /= 2.03;
    am *= pow(2.03, -h);
  }
  return sum / sqrt(max(tot, 1e-9));
}

fn cl_billow_at(bOff: u32, side: u32, mask: i32, i: vec3i) -> vec4f {
  let q = vec3u(i & vec3i(mask));
  return cl_billow_texel(bOff + (q.z * side + q.y) * side + q.x);
}

fn cl_billow(base: u32, p: vec3f) -> vec4f {
  let bOff = cl_flags(base).w;
  let rawSide = cl_u4(base, 6u).w;
  let side = select(rawSide, 128u, rawSide == 0u);
  let mask = i32(side - 1u);
  let q = p * (f32(side) / 16.0);
  let f = floor(q);
  let t = q - f;
  let i = vec3i(f);
  var at: array<vec4f, 8>;
  for (var k = 0u; k < 8u; k++) { at[k] = cl_billow_at(bOff, side, mask, i + cl_cube(k)); }
  let a = mix(mix(at[0], at[1], t.x), mix(at[2], at[3], t.x), t.y);
  let b = mix(mix(at[4], at[5], t.x), mix(at[6], at[7], t.x), t.y);
  return mix(a, b, t.z);
}

fn cl_crosses(base: u32, p: vec3f, d: vec3f, h: f32, last: bool) -> f32 {
  let r = cl_r(base);
  let b = dot(vec3f(p.xy, p.z + r), d);
  let z = cl_height(base, p);
  let c = (z - h) * (z + h + 2.0 * r);
  let q = b * b - c;
  if (q <= 0.0) { return -1.0; }
  let s = sqrt(q);
  if (last) {
    if (b < 0.0) { return -b + s; }
    return -c / (b + s);
  }
  if (b < 0.0) { return c / (-b + s); }
  return -b - s;
}

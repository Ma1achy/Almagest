// Resolved stars of the diffuse stellar population (scene/star-counts.ts).
// The importing module binds `star_header`, a uniform of 96 floats (enable,
// pc per scene unit, drawn stars per pixel cap, luminosity function grid
// and its three cumulative tables), and an rgba32uint image whose texel holds
// log2 cumulative counts N(<m) at STAR_EDGES apparent magnitudes (middle
// band, f16), the faintest of which is the isolated limit `cut` (f16), the
// drawn (confusion) limit (f16), log2 of the resolved middle-band light
// (f16) and its colour, log2 R/G and B/G in 8 bits each.

const STAR_EDGES = 4u;
const STAR_EDGE_STEP = 3.5;
const STAR_BINS = 13u;
const STAR_BIN_STEP = 2.0;
// Brightest absolute magnitude of the diffuse LF (LF_TOP).
const STAR_LF_TOP = -2.5;

struct StarPixel {
  n: array<f32, 4>,
  cut: f32,
  drawn: f32,
  rgb: vec3f,
}

fn star_hdr(i: u32) -> f32 { return star_header[i / 4u][i % 4u]; }

fn star_lf(m: f32, table: u32) -> f32 {
  let n = star_hdr(5u);
  let x = clamp((m - star_hdr(3u)) / star_hdr(4u), 0.0, n - 1.001);
  let i = u32(x);
  let f = x - f32(i);
  let base = 8u + table * u32(n);
  return mix(star_hdr(base + i), star_hdr(base + i + 1u), f);
}

// Stars brighter than absolute magnitude m per unit light (one M = 0 star).
fn star_brighter(m: f32) -> f32 {
  if (m <= STAR_LF_TOP) { return 0.0; }
  return star_lf(m, 0u);
}

// Sum of squared luminosities (M = 0 units) of stars brighter than m, per unit light.
fn star_square_brighter(m: f32) -> f32 {
  if (m <= STAR_LF_TOP) { return 0.0; }
  return star_lf(m, 2u);
}

// Fraction of the light in stars brighter than absolute magnitude m.
fn star_light_brighter(m: f32) -> f32 {
  if (m <= STAR_LF_TOP) { return 0.0; }
  return star_lf(m, 1u);
}

fn star_log(x: f32) -> f32 { return log2(max(x, 1e-30)); }

fn star_pack(n: array<f32, 4>, cut: f32, drawn: f32, rgb: vec3f) -> vec4u {
  let colour = clamp((vec2f(star_log(rgb.x), star_log(rgb.z)) - star_log(rgb.y)) * 32. + 128., vec2f(0), vec2f(255));
  return vec4u(pack2x16float(vec2f(star_log(n[0]), star_log(n[1]))),
               pack2x16float(vec2f(star_log(n[2]), star_log(n[3]))),
               pack2x16float(vec2f(cut, drawn)),
               pack2x16float(vec2f(star_log(rgb.y), 0.)) | (u32(round(colour.x)) << 16u) | (u32(round(colour.y)) << 24u));
}

fn star_unpack(t: vec4u) -> StarPixel {
  let a = unpack2x16float(t.x);
  let b = unpack2x16float(t.y);
  let c = unpack2x16float(t.z);
  let g = unpack2x16float(t.w & 0xffffu).x;
  let colour = (vec2f(f32((t.w >> 16u) & 255u), f32(t.w >> 24u)) - 128.) / 32.;
  let logs = array<f32, 4>(a.x, a.y, b.x, b.y);
  var n: array<f32, 4>;
  for (var j = 0u; j < 4u; j++) { n[j] = select(exp2(logs[j]), 0., logs[j] < -99.); }
  let light = select(exp2(g), 0., g < -99.);
  return StarPixel(n, c.x, c.y, light * vec3f(exp2(colour.x), 1., exp2(colour.y)));
}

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

// Header slots past the tables (scene/star-counts.ts, starFieldHeader).
const STAR_HDR_SUN = 84u;      // xyz: the Sun, scene units
const STAR_HDR_CATALOGUE = 87u; // faintest catalogue V seen from the Sun; < -50 without a catalogue
const STAR_HDR_EXTINCTION = 88u; // mean V extinction a0 (mag/kpc), layer scale height (kpc)
const STAR_HDR_PSF = 90u;      // Gaussian sigma (px) of a point source's reconstruction

// Stars the solar-neighbourhood catalogue owns (scene/solar-neighbourhood.ts):
// those brighter than the returned absolute magnitude at world position p,
// which the Sun sees brighter than the catalogue limit under the mean
// extinction. Without a catalogue nothing is owned.
fn star_owned_mag(p: vec3f) -> f32 {
  let limit = star_hdr(STAR_HDR_CATALOGUE);
  if (limit < -50.) { return -99.; }
  let rel = (p - vec3f(star_hdr(STAR_HDR_SUN), star_hdr(STAR_HDR_SUN + 1u), star_hdr(STAR_HDR_SUN + 2u))) * star_hdr(1u);
  let d = max(length(rel), 1e-3);
  let a0 = star_hdr(STAR_HDR_EXTINCTION);
  let h = star_hdr(STAR_HDR_EXTINCTION + 1u) * 1e3;
  let s = max(abs(rel.z) / d, 1e-3);
  let x = d * s / h;
  let extinction = select(a0 * d * 1e-3, a0 * h * 1e-3 / s * (1. - exp(-x)), x > 1e-4);
  return limit - 5. * log(d / 10.) / log(10.) - extinction;
}

// Error function, |error| < 1.5e-7 (Abramowitz & Stegun 7.1.26).
fn star_erf(x: f32) -> f32 {
  let t = 1. / (1. + .3275911 * abs(x));
  let y = 1. - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t) * exp(-min(x * x, 80.));
  return select(-y, y, x >= 0.);
}

// A point source is drawn as its pixel-integrated Gaussian reconstruction,
// never as a single pixel: the image of a sampled scene is band-limited at
// the detector's Nyquist frequency (FWHM >= 2 px including the instrument
// PSF; the CPU sets sigma in quadrature with the telescope core). The
// footprint is cut at STAR_PSF_REACH and renormalised per axis, so every
// star deposits exactly its flux wherever it falls on the grid.
const STAR_PSF_REACH = 3.;
fn star_psf_sigma() -> f32 { return max(star_hdr(STAR_HDR_PSF), .35); }
fn star_psf_axis(offset: f32, sigma: f32) -> f32 {
  if (abs(offset) > STAR_PSF_REACH) { return 0.; }
  let k = .70710678 / sigma;
  let lo = offset + ceil(-STAR_PSF_REACH - offset);
  let hi = offset + floor(STAR_PSF_REACH - offset);
  let norm = star_erf((hi + .5) * k) - star_erf((lo - .5) * k);
  return (star_erf((offset + .5) * k) - star_erf((offset - .5) * k)) / max(norm, 1e-6);
}

// At an image edge the source still pays exactly the flux deposited.
fn star_axis(p: f32, c: f32, length_px: f32, sigma: f32) -> f32 {
  if (abs(p - c) > STAR_PSF_REACH) { return 0.; }
  let w = star_psf_axis(p - c, sigma);
  if (min(c, length_px - c) >= STAR_PSF_REACH) { return w; }
  let lo = max(.5, ceil(c - STAR_PSF_REACH - .5) + .5);
  let hi = min(length_px - .5, floor(c + STAR_PSF_REACH - .5) + .5);
  let k = .70710678 / sigma;
  let norm = star_erf((hi - c + .5) * k) - star_erf((lo - c - .5) * k);
  return (star_erf((p - c + .5) * k) - star_erf((p - c - .5) * k)) / max(norm, 1e-6);
}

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

// Triangular hand-off over half a magnitude. The catalogue selection
// can reach beyond the frame limit, but overlaps the same population.
fn star_reserved(c: f32, owned_mag: f32) -> f32 {
  let q = .25 * (star_light_brighter(c - .25) + 2. * star_light_brighter(c) + star_light_brighter(c + .25));
  return max(q, star_light_brighter(owned_mag));
}

// The catalogue has already replaced the expected bright tail. If its
// measured flux exceeds that expectation, debit only the difference from
// the remaining stellar population within the same PSF footprint.
fn population_fraction(model: vec3f, remaining: vec3f, measured: vec3f) -> vec3f {
  let room = max(model - measured, vec3f(0.));
  return select(min(vec3f(1.), room / max(remaining, vec3f(1e-30))), vec3f(1.), measured == vec3f(0.));
}

fn star_log(x: f32) -> f32 { return log2(max(x, 1e-30)); }

fn star_pack(n: array<f32, 4>, cut: f32, drawn: f32, rgb: vec3f) -> vec4u {
  // Round down, so decoding never borrows from the continuum. If
  // the colour is outside the representable range, reduce G first.
  let g = min(star_log(rgb.y), min(star_log(rgb.x), star_log(rgb.z)) + 4.);
  let bits = pack2x16float(vec2f(g, 0.));
  let lower = select(bits, select(bits - 1u, bits + 1u, g < 0.), unpack2x16float(bits).x > g);
  let colour = clamp((vec2f(star_log(rgb.x), star_log(rgb.z)) - unpack2x16float(lower).x) * 32. + 128., vec2f(0), vec2f(255));
  return vec4u(pack2x16float(vec2f(star_log(n[0]), star_log(n[1]))),
               pack2x16float(vec2f(star_log(n[2]), star_log(n[3]))),
               pack2x16float(vec2f(cut, drawn)),
               lower | (u32(colour.x) << 16u) | (u32(colour.y) << 24u));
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

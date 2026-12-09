// Model sampling (the model tier, ADR 0010): one invocation per candidate sample of the bulge,
// halo, bar, ring and disc (or a smooth galaxy's Sersic profile), each with its own bounded
// rejection loop on its own random draws (Stream.stipple, index = sample, draw = local counter),
// classified as a dot (old, disc or young population), a knot, a sparkle star or a drawn star.
// Nothing here depends on the camera: the dust optical depth is culled in compute/project.wgsl
// from the uniform stored in u_tau, so orbiting never re-rolls the stipple (ADR 0004).
//
// Reference: generate (app23.js:L221-273). CPU twin: src/fallback/kernels/stipple.ts, which has
// the same structure, line for line; a change here is a change there (ADR 0014).

// Counter-based random numbers (ADR 0004), the twin of src/core/rng.ts.
//
// Every draw is a pure function of (seed, stream, index, draw): pcg4d (Jarzynski and Olano,
// "Hash Functions for GPU Rendering", JCGT 2020), 32-bit integer operations only, so every GPU
// and the CPU compute the same bits. Checked against tests/vectors/rng.json (tests/gpu/rng.ts).

fn pcg4d(key: vec4<u32>) -> vec4<u32> {
  var v = key * 1664525u + 1013904223u;
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  v ^= v >> vec4<u32>(16u);
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  return v;
}

// A random u32 for (seed, stream, index, draw): word x of pcg4d.
fn rand_u32(seed: u32, stream: u32, index: u32, draw: u32) -> u32 {
  return pcg4d(vec4<u32>(seed, stream, index, draw)).x;
}

// A u32 to a uniform f32 in [0, 1): f32(u >> 8) * 2^-24, exact.
fn u32_to_unit(u: u32) -> f32 {
  return f32(u >> 8u) * (1.0 / 16777216.0);
}

fn rand_f32(seed: u32, stream: u32, index: u32, draw: u32) -> f32 {
  return u32_to_unit(rand_u32(seed, stream, index, draw));
}

// A standard normal from draws `draw` and `draw + 1` (Box-Muller, cosine branch). Uses log, sqrt
// and cos, so it matches the CPU within a tolerance, not bit for bit. cos(2 pi u2) is computed as
// -cos(2 pi u2 - pi), with the argument clamped to [-pi, pi], where WGSL bounds cos's error.
fn rand_gauss(seed: u32, stream: u32, index: u32, draw: u32) -> f32 {
  let u1 = rand_f32(seed, stream, index, draw);
  let u2 = rand_f32(seed, stream, index, draw + 1u);
  let r = sqrt(-2.0 * log(1.0 - u1));
  // clamped to the largest f32 not above pi: f32(pi) itself is just above pi
  let arg = clamp(6.2831853071795864 * u2 - 3.1415926535897932, -3.1415925, 3.1415925);
  return r * -cos(arg);
}

// Shared maths: angle wrapping, and smooth value noise on an integer lattice, the twin of
// src/core/noise.ts (replacing the reference's sin-hash vnoise, app23.js:L73-75; ADR 0004).



const PI: f32 = 3.14159265358979;
const TAU: f32 = 6.28318530717959;

// The noise stream (src/core/streams.ts: Stream.noise); the salt goes in the bits above it.
const STREAM_NOISE: u32 = 14u;

// wrapPi (app23.js:L131): an angle into [-pi, pi).
fn wrap_pi(a: f32) -> f32 {
  let b = a + PI;
  var x = b - TAU * floor(b / TAU);
  if (x >= TAU) {
    x = x - TAU;
  }
  return x - PI;
}

fn noise_corner(ix: i32, iy: i32, seed: u32, salt: u32) -> f32 {
  return u32_to_unit(pcg4d(vec4<u32>(bitcast<u32>(ix), bitcast<u32>(iy), seed, STREAM_NOISE | (salt << 8u))).x);
}

// Smooth value noise in [0, 1): smoothstep interpolation of lattice corners.
fn vnoise(x: f32, y: f32, seed: u32, salt: u32) -> f32 {
  let xi = floor(x);
  let yi = floor(y);
  let xf = x - xi;
  let yf = y - yi;
  let u = (xf * xf) * (3.0 - 2.0 * xf);
  let v = (yf * yf) * (3.0 - 2.0 * yf);
  let ix = i32(xi);
  let iy = i32(yi);
  let a = noise_corner(ix, iy, seed, salt);
  let b = noise_corner(ix + 1, iy, seed, salt);
  let c = noise_corner(ix, iy + 1, seed, salt);
  let d = noise_corner(ix + 1, iy + 1, seed, salt);
  let t1 = (b - a) * u;
  let t2 = (c - a) * v;
  let t3 = ((((a - b) - c) + d) * u) * v;
  return ((a + t1) + t2) + t3;
}

// Sine and cosine from + - * only (Cephes sinf/cosf), the twins of src/core/f32math.ts. WGSL's
// built-in sin and cos may be off by 2^-11 (absolute), up to a plate pixel at the radii the
// stipple reaches; these are about 1 ULP for |x| < 8192 and the same on every adapter.
// Each has a single return: SwiftShader's SPIR-V optimiser wraps a function with an early return
// in a one-trip loop before inlining it, and a loop at every call made the stipple pipeline's
// compile outlast CI's GPU limit.
const FOPI: f32 = 1.27323954473516;
const DP1: f32 = 0.78515625;
const DP2: f32 = 2.4187564849853515625e-4;
const DP3: f32 = 3.77489497744594108e-8;

fn sin_poly(x: f32, z: f32) -> f32 {
  return ((((-1.9515295891e-4 * z + 8.3321608736e-3) * z) + -1.6666654611e-1) * z) * x + x;
}

fn cos_poly(z: f32) -> f32 {
  return ((((2.443315711809948e-5 * z + -1.388731625493765e-3) * z) + 4.166664568298827e-2) * z) * z - 0.5 * z + 1.0;
}

// (octant, reduced argument) of |x|
fn trig_reduce(ax: f32) -> vec2<f32> {
  var j = i32(FOPI * ax);
  var y = f32(j);
  if ((j & 1) != 0) {
    j = j + 1;
    y = y + 1.0;
  }
  let r = ((ax - y * DP1) - y * DP2) - y * DP3;
  return vec2<f32>(f32(j & 7), r);
}

fn sin_f(x: f32) -> f32 {
  var sign = 1.0;
  if (x < 0.0) {
    sign = -1.0;
  }
  let jr = trig_reduce(abs(x));
  var j = i32(jr.x);
  let r = jr.y;
  if (j > 3) {
    sign = -sign;
    j = j - 4;
  }
  let z = r * r;
  var y: f32;
  if (j == 1 || j == 2) {
    y = cos_poly(z);
  } else {
    y = sin_poly(r, z);
  }
  return select(y, -y, sign < 0.0);
}

fn cos_f(x: f32) -> f32 {
  var sign = 1.0;
  let jr = trig_reduce(abs(x));
  var j = i32(jr.x);
  let r = jr.y;
  if (j > 3) {
    j = j - 4;
    sign = -sign;
  }
  if (j > 1) {
    sign = -sign;
  }
  let z = r * r;
  var y: f32;
  if (j == 1 || j == 2) {
    y = sin_poly(r, z);
  } else {
    y = cos_poly(z);
  }
  return select(y, -y, sign < 0.0);
}

fn tan_f(x: f32) -> f32 {
  return sin_f(x) / cos_f(x);
}

// A standard normal from draws `draw` and `draw + 1` (Box-Muller, cosine branch), as rand_gauss in
// common/rng.wgsl but with cos_f, so that it is the same on every adapter to a few ULP (the
// Sersic radius raises it to the power n). Twin: randGaussF in src/core/f32math.ts.
fn rand_gauss_f(seed: u32, stream: u32, index: u32, draw: u32) -> f32 {
  let u1 = rand_f32(seed, stream, index, draw);
  let u2 = rand_f32(seed, stream, index, draw + 1u);
  let r = sqrt(-2.0 * log(1.0 - u1));
  return r * cos_f(TAU * u2);
}

// Value noise with an optional table of lattice corners per salt: the twin of `vnoise(…, field)`
// in src/core/noise.ts. The engine's own field is empty (every salt hashed, as common/math.wgsl's
// vnoise); the golden runner fills it with v21's corners so a comparison draws v21's pattern.
//
// noise_tab: per salt (16 of them) 8 words [x0 (i32), y0 (i32), w, h (0: hashed), offset, 0, 0, 0],
// then the tables' values as f32 bits; corner (ix, iy) = values[offset + wrap(iy - y0, h) * w +
// wrap(ix - x0, w)]. Every shader that imports this binds the buffer at binding 30.



@group(0) @binding(30) var<storage, read> noise_tab: array<u32>;

fn wrap_i(i: i32, n: u32) -> u32 {
  let m = i32(n);
  return u32(((i % m) + m) % m);
}

fn noise_corner_t(ix: i32, iy: i32, seed: u32, salt: u32) -> f32 {
  let h = salt * 8u;
  let w = noise_tab[h + 2u];
  // one return, as sin_f's (common/math.wgsl): an early one costs SwiftShader a loop at each call
  var c = 0.0;
  if (w == 0u) {
    c = noise_corner(ix, iy, seed, salt);
  } else {
    let x0 = bitcast<i32>(noise_tab[h]);
    let y0 = bitcast<i32>(noise_tab[h + 1u]);
    let th = noise_tab[h + 3u];
    let o = noise_tab[h + 4u];
    c = bitcast<f32>(noise_tab[o + wrap_i(iy - y0, th) * w + wrap_i(ix - x0, w)]);
  }
  return c;
}

// vnoise (common/math.wgsl) with the corners of noise_corner_t, the same arithmetic.
fn vnoise_t(x: f32, y: f32, seed: u32, salt: u32) -> f32 {
  let xi = floor(x);
  let yi = floor(y);
  let xf = x - xi;
  let yf = y - yi;
  let u = (xf * xf) * (3.0 - 2.0 * xf);
  let v = (yf * yf) * (3.0 - 2.0 * yf);
  let ix = i32(xi);
  let iy = i32(yi);
  let a = noise_corner_t(ix, iy, seed, salt);
  let b = noise_corner_t(ix + 1, iy, seed, salt);
  let c = noise_corner_t(ix, iy + 1, seed, salt);
  let d = noise_corner_t(ix + 1, iy + 1, seed, salt);
  let t1 = (b - a) * u;
  let t2 = (c - a) * v;
  let t3 = ((((a - b) - c) + d) * u) * v;
  return ((a + t1) + t2) + t3;
}

// Stipple samples: the model tier's output (compute/stipple.wgsl), read by the view tier
// (compute/project.wgsl). Twin of SAMPLE_LAYOUT in src/fallback/kernels/stipple.ts and of
// src/model/classes.ts; tests/unit/layout.test.ts checks the layout.

struct Sample {
  // galaxy frame (galaxy units); for a Sersic sample, (x, y) on the sky before the roll
  pos: vec3<f32>,
  // class in the low byte, flags above
  cls: u32,
  // drawing (atlas layer)
  tile: u32,
  // quad size, plate units
  size: f32,
  // rotation, radians
  rot: f32,
  // the stored uniform of the dust optical-depth cull
  u_tau: f32,
}

const CLS_OLD: u32 = 0u;
const CLS_DISC: u32 = 1u;
const CLS_YOUNG: u32 = 2u;
const CLS_KNOT: u32 = 3u;
const CLS_STAR: u32 = 4u;
const CLS_RSTAR: u32 = 5u;
const CLS_NONE: u32 = 255u;
const CLASS_COUNT: u32 = 6u;

const FLAG_SERSIC2D: u32 = 256u;
const FLAG_TAU: u32 = 512u;
const FLAG_LANE: u32 = 1024u;
const FLAG_CARVE: u32 = 2048u;
const FLAG_BRIGHT: u32 = 4096u;
const FLAG_DIM_DISC: u32 = 131072u;
const FLAG_DIM_BULGE: u32 = 262144u;


// The galaxy description: GALAXY_LAYOUT in src/model/galaxy.ts.
struct Galaxy {
  seed: u32,
  n: u32,
  arms: u32,
  n_var_arms: u32,
  n_spurs: u32,
  n_dust: u32,
  n_dot_pool: u32,
  n_knot_pool: u32,
  n_star_tiles: u32,
  flags: u32,
  key: u32,
  n_groups: u32,
  c_bulge: f32,
  c_halo: f32,
  c_bar: f32,
  c_ring: f32,
  tot: f32,
  bulge_a: f32,
  bulge_flat: f32,
  bar_len: f32,
  ring_r: f32,
  thick: f32,
  pitch: f32,
  arm_strength: f32,
  arm_width: f32,
  flocc: f32,
  arm_r0: f32,
  arm_inner: f32,
  patchy: f32,
  irr: f32,
  sersic_n: f32,
  sersic_b: f32,
  re: f32,
  dust: f32,
  star_mix: f32,
  knots: f32,
  sparkle: f32,
  pen_dot: f32,
  lop: f32,
  lop_a: f32,
  warp: f32,
  warp_a: f32,
  rmax: f32,
  n_extra: u32,
  n_ss_small: u32,
  n_ss_bright: u32,
  spike: f32,
  n_stream: u32,
  s0_r: f32,
  s0_span: f32,
  s0_a: f32,
  s0_tilt: f32,
  s1_r: f32,
  s1_span: f32,
  s1_a: f32,
  s1_tilt: f32,
}

// A ring-knot cluster or a clump (GROUP_LAYOUT in src/model/galaxy.ts, src/model/clumps.ts).
struct Group {
  c: vec3<f32>,
  s: f32,
  // its first extra sample
  first: u32,
  // marks, then drawn stars
  count: u32,
  rstars: u32,
  // kind in the low byte (0 ring knots, 1 clump), the group's index within its kind above
  tag: u32,
}

// a small drawn star's high bit in the pool: an asterisk (STAR_ASTERISK in src/model/galaxy.ts)
const STAR_ASTERISK: u32 = 0x80000000u;

// Layout of `shape` (SHAPE in src/model/galaxy.ts)
const SHAPE_ARMS: u32 = 0u;
const SHAPE_SPURS: u32 = 12u;
const SHAPE_DUST: u32 = 20u;
const KNOT_POOL: u32 = 24u;

const FLAG_ARMS_ON: u32 = 1u;
const FLAG_SERSIC: u32 = 2u;
const FLAG_BULGE_SERSIC: u32 = 4u;
const FLAG_BULGE_PEANUT: u32 = 8u;
const FLAG_STARS_SMOOTH: u32 = 16u;
const FLAG_THIN_DISC: u32 = 32u;
const FLAG_POP: u32 = 64u;
const FLAG_PROLATE: u32 = 128u;
const FLAG_DISC_AUTO: u32 = 256u;
const FLAG_TYPE_AUTO: u32 = 512u;
const FLAG_BAR_ENDS: u32 = 1024u;
const FLAG_BAR_ARMS: u32 = 2048u;
const FLAG_YOUNG_DOWN: u32 = 4096u;
const FLAG_INCL_DIM: u32 = 8192u;
const FLAG_OUTER_RING: u32 = 16384u;
const BAR_ARM_M: f32 = 0.5;
const BAR_ARM_U: f32 = 0.5;
// the bar's end hooks toward the arm it feeds, and the arm starts at the hooked tip (ADR 0129; `BAR_*` in core/params.ts)
const BAR_TIP_Y: f32 = 0.28;
const BAR_HOOK_U: f32 = 0.7;
const BAR_ROOT: f32 = 0.12;
const BAR_ROOT_L: f32 = 0.15;
const BAR_ROOT_W: f32 = 0.05;
const BAR_TIP_PHASE: f32 = 0.273008703;

// noise salts (NoiseSalt in src/core/noise.ts)
const SALT_FLOCC: u32 = 1u;
const SALT_PATCHY: u32 = 2u;
const SALT_IRR: u32 = 3u;
const SALT_RING: u32 = 4u;
const SALT_POP: u32 = 14u;

const STREAM_STIPPLE: u32 = 2u;
const STREAM_CLUMPS: u32 = 5u;
const STREAM_RING_KNOTS: u32 = 15u;
const GROUP_STRIDE: u32 = 256u;
const DEG: f32 = 0.0174532925199433;

@group(0) @binding(0) var<uniform> galaxy: Galaxy;
@group(0) @binding(1) var<storage, read> shape: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> pool: array<u32>;
@group(0) @binding(3) var<storage, read> dot_base: array<f32>;
@group(0) @binding(4) var<storage, read_write> samples: array<Sample>;
@group(0) @binding(5) var<storage, read> groups: array<Group>;

// The draws of one sample.
var<private> rng_stream: u32 = STREAM_STIPPLE;
var<private> rng_index: u32;
var<private> rng_draw: u32;

fn next() -> f32 {
  let x = rand_f32(galaxy.key, rng_stream, rng_index, rng_draw);
  rng_draw = rng_draw + 1u;
  return x;
}

fn gauss() -> f32 {
  let g = rand_gauss_f(galaxy.key, rng_stream, rng_index, rng_draw);
  rng_draw = rng_draw + 2u;
  return g;
}

// `barEnds`: the winding of an arm of pitch p (radians) at ln-radius u past its start (ADR 0121, 0125)
fn bar_winding(p: f32, u: f32) -> f32 {
  let p0 = BAR_ARM_M * p;
  let b = p * (1.0 - BAR_ARM_M) / BAR_ARM_U;
  let uc = min(u, BAR_ARM_U);
  return (log(sin_f(p0 + b * uc)) - log(sin_f(p0))) / b + (u - uc) / tan_f(p);
}

// armPhase(R, k) (app23.js:L127)
fn arm_phase(R: f32, k: u32) -> f32 {
  let r0 = galaxy.arm_r0;
  let a = (k % galaxy.n_var_arms) * 2u + SHAPE_ARMS;
  let s0 = shape[a];
  let s1 = shape[a + 1u];
  let pitch = galaxy.pitch * s0.x;
  var ph = log(max(R, r0) / r0) / tan_f(clamp(pitch, 4.0, 60.0) * DEG);
  if ((galaxy.flags & FLAG_BAR_ARMS) != 0u) {
    ph = bar_winding(clamp(pitch, 4.0, 60.0) * DEG, log(max(R, r0) / r0)) + BAR_TIP_PHASE;
  }
  // an arm's own phase and wiggle grow in over the first 0.6 past the bar's tip (ADR 0129)
  var ramp = 1.0;
  if ((galaxy.flags & FLAG_BAR_ARMS) != 0u) {
    ramp = ss(r0, r0 + 0.6, R);
  }
  ph = (ph + s0.z * ramp) + (s1.x * sin_f(R * s1.y + s1.z)) * ramp;
  return ph;
}

// how far past its end an arm takes to fade out: v21's 0.4, or with `discAuto` a scale length (ADR 0108)
// (these helpers return once: SwiftShader wraps a function with an early return in a loop at every
// call, see sin_f in common/math.wgsl)
fn arm_taper() -> f32 {
  return select(0.4, 1.0, (galaxy.flags & FLAG_DISC_AUTO) != 0u);
}

// the arm density averaged over the angle at radius R (`discAuto`, ADR 0108): the sampler divides its
// acceptance by this so the radial profile stays exponential where the arms end. Twin of `armMean`.
fn arm_mean(R: f32) -> f32 {
  // no arms: the loop adds nothing and the mean is 0
  let arms = galaxy.arms;
  let taper = arm_taper();
  var sum = 0.0;
  for (var k = 0u; k < arms; k++) {
    let a = (k % galaxy.n_var_arms) * 2u + SHAPE_ARMS;
    let s0 = shape[a];
    var fade = 1.0;
    if (R > s0.w) {
      fade = max(0.0, 1.0 - (R - s0.w) / taper);
    }
    sum = sum + (s0.y * fade) * ((galaxy.arm_width * 1.7724539) / (2.0 * f32(arms)));
  }
  return min(sum, 0.95);
}

// armProfile(R, th) (app23.js:L132-144): the arm density, with spurs and flocculence; 0 with no arms.
fn arm_profile(R: f32, th: f32) -> f32 {
  var fv = 0.0;
  if (galaxy.arms >= 1u) {
    fv = arm_profile_of(R, th, galaxy.arms);
  }
  return fv;
}

// arm_profile of a galaxy with arms >= 1
fn arm_profile_of(R: f32, th: f32, arms: u32) -> f32 {
  let per = TAU / f32(arms);
  let half = per / 2.0;
  let w = galaxy.arm_width;
  let w2 = w * w;
  var fv = 0.0;
  let taper = arm_taper();
  // the arms (j < arms), then the spurs, through one call of arm_phase: SwiftShader inlines every
  // call, and three of them here (each arm, each spur's root, the flocculence) made this pipeline's
  // compile outlast CI's GPU limit. The flocculence takes arm 0's phase at R.
  var ph0 = 0.0;
  for (var j = 0u; j < arms + galaxy.n_spurs; j++) {
    let spur = j >= arms;
    var sp = vec4<f32>(0.0);
    var Rq = R;
    var k = j;
    if (spur) {
      sp = shape[SHAPE_SPURS + (j - arms)];
      Rq = sp.y;
      k = u32(sp.x);
    }
    let ph = arm_phase(Rq, k);
    if (j == 0u) {
      ph0 = ph;
    }
    if (!spur) {
      let a = (k % galaxy.n_var_arms) * 2u + SHAPE_ARMS;
      let s0 = shape[a];
      let rmax = s0.w;
      if (R > rmax + taper) {
        continue;
      }
      let d = wrap_pi((th - ph) - per * f32(k));
      let x = d / half;
      var gk = exp(-(x * x) / w2) * s0.y;
      if (R > rmax) {
        gk = gk * max(0.0, 1.0 - (R - rmax) / taper);
      }
      if (gk > fv) {
        fv = gk;
      }
      continue;
    }
    let sk = sp.x;
    let R0 = sp.y;
    let len = sp.z;
    let pk = sp.w;
    if (R < R0 || R > R0 + len) {
      continue;
    }
    let base = ph + per * sk;
    let sp_p = clamp(galaxy.pitch * pk, 10.0, 70.0) * DEG;
    var adv = log(R / R0) / tan_f(sp_p);
    if ((galaxy.flags & FLAG_BAR_ARMS) != 0u) {
      let r0a = galaxy.arm_r0;
      adv = bar_winding(sp_p, log(max(R, r0a) / r0a)) - bar_winding(sp_p, log(max(R0, r0a) / r0a));
    }
    let want = base + adv;
    let ds = wrap_pi(th - want) / half;
    let gs = (0.8 * exp(-(ds * ds) / (0.5 * w2))) * (1.0 - (R - R0) / len);
    if (gs > fv) {
      fv = gs;
    }
  }
  let flocc = galaxy.flocc;
  if (flocc > 0.0) {
    let n = vnoise_t(R * 2.2 + 11.0, (th - ph0) * 1.6, galaxy.seed, SALT_FLOCC);
    fv = fv * ((1.0 - flocc) + flocc * max(0.0, (n - 0.35) * 2.2));
  }
  let inner = galaxy.arm_inner;
  if (R < inner) {
    fv = fv * (R / inner);
  }
  return fv;
}

// Marsaglia and Tsang's gamma sampler (gammaS, app23.js:L76), bounded at 64 tries.
fn gamma_s(k: f32) -> f32 {
  var boost = 1.0;
  var kk = k;
  if (kk < 1.0) {
    boost = pow(next(), 1.0 / kk);
    kk = kk + 1.0;
  }
  let d = kk - 1.0 / 3.0;
  let c = 1.0 / sqrt(9.0 * d);
  for (var t = 0; t < 64; t++) {
    let x = gauss();
    let b = 1.0 + c * x;
    let v = (b * b) * b;
    if (v <= 0.0) {
      continue;
    }
    let u = next();
    if (log(u) < ((0.5 * x) * x + d - d * v) + d * log(v)) {
      return (d * v) * boost;
    }
  }
  return d * boost;
}

fn put(i: u32, p: vec3<f32>, cls: u32, tile: u32, size: f32, rot: f32, u_tau: f32) {
  samples[i] = Sample(p, cls, tile, size, rot, u_tau);
}

fn dot_tile() -> u32 {
  let n = galaxy.n_dot_pool;
  return pool[KNOT_POOL + min(n - 1u, u32(floor(next() * f32(n))))];
}

// A drawn star (rstar, app23.js:L184-190): which drawing, how big (before the zoom's growth) and
// how it is turned, on the sample's own draws; without an `sstars` sheet the star is classified
// (and counted) but has nothing to draw. `young` makes a bright one likelier unless `forced`. CPU
// twin: drawStar in src/fallback/kernels/stipple.ts.
struct Star {
  tile: u32,
  size: f32,
  rot: f32,
  bright: bool,
}

// A hash of a number into 0 to 1 that costs no draw (the tints' scatter).
fn jitter(x: f32, k: f32, o: f32) -> f32 {
  let v = x * k + o;
  return v - floor(v);
}

fn tint_at(T: f32, lo: f32, hi: f32) -> u32 {
  return u32(min(hi, max(lo, floor(T + 0.5))));
}

// The tint of a dot for the colour plate (ADR 0091): which of the palette's fifteen inks it is
// printed in; the model is described at tintOf in src/fallback/kernels/stipple.ts, its CPU twin.
fn tint_of(cls: u32, comp: u32, thick: bool, Rg: f32, arm: f32, cn: f32, j1: f32, j2: f32) -> u32 {
  let sc = (j1 + j2) - 1.0;
  let hue_patch = (cn - 0.5) * 2.0;
  if (cls == CLS_KNOT) {
    if (j1 < 0.2) {
      return 13u;
    }
    return select(12u, 14u, j2 < 0.12);
  }
  if (cls == CLS_STAR) {
    return tint_at(9.0 + sc * 1.2, 8.0, 10.0);
  }
  if (cls == CLS_YOUNG) {
    return tint_at((9.2 + 1.3 * hue_patch) + 1.2 * sc, 7.0, 11.0);
  }
  if (cls == CLS_OLD) {
    if (comp == 1u) {
      return tint_at(6.3 + 1.3 * sc, 3.0, 8.0);
    }
    if (thick) {
      return tint_at(5.0 + 1.3 * sc, 3.0, 8.0);
    }
    return tint_at((3.1 + 2.7 * ss(0.0, 1.6, Rg)) + 1.1 * sc, 2.0, 8.0);
  }
  var T = (5.0 + 2.8 * ss(0.3, 3.0, Rg)) + 1.0 * hue_patch;
  T = T + 0.9 * sc;
  if (comp == 3u) {
    T = T + 2.5;
  } else if (comp == 2u) {
    T = T - 0.5;
  }
  // the arms' trailing edge is dusty: its stars are reddened
  if (arm > 0.3 && arm < 0.55) {
    let w = 1.0 - abs(arm - 0.425) / 0.125;
    if (w > 0.0) {
      T = T - 2.4 * w;
    }
  }
  return tint_at(T, 1.0, 9.0);
}

fn draw_star(young: bool, forced: bool) -> Star {
  var p = 0.05;
  if (young) {
    p = 0.18;
  }
  return draw_star_p(p, forced);
}

// smoothstep as the polynomial, so the CPU twin computes the same f32 steps
fn ss(e0: f32, e1: f32, x: f32) -> f32 {
  let t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
  return (t * t) * (3.0 - 2.0 * t);
}

// a star whose chance of being a bright one is `p` (0.05 old, 0.18 young: v21's two values)
fn draw_star_p(p_bright: f32, forced: bool) -> Star {
  let ns = galaxy.n_ss_small;
  let nb = galaxy.n_ss_bright;
  if (ns == 0u) {
    return Star(0u, 0.0, 0.0, false);
  }
  var br = forced;
  if (!br) {
    br = next() < p_bright;
  }
  let off = KNOT_POOL + galaxy.n_dot_pool;
  var tile = 0u;
  var asterisk = false;
  if (br && nb > 0u) {
    tile = pool[off + ns + min(nb - 1u, u32(floor(next() * f32(nb))))];
  } else {
    let e = pool[off + min(ns - 1u, u32(floor(next() * f32(ns))))];
    asterisk = (e & STAR_ASTERISK) != 0u;
    tile = e & 0x7fffffffu;
  }
  let pd = galaxy.pen_dot;
  // stellar populations (ADR 0090): a wider spread of faint sizes and a steeper tail of bright ones
  let pop = (galaxy.flags & FLAG_POP) != 0u;
  var size = 0.0;
  if (br) {
    size = (9.0 + select(9.0, 12.0, pop) * pow(next(), select(2.4, 3.0, pop))) * pd;
  } else {
    size = exp(log(4.6) + select(0.38, 0.55, pop) * gauss()) * pd;
  }
  var sd = 0.2;
  if (br) {
    sd = 0.1;
  } else if (asterisk) {
    sd = 0.35;
  }
  let rot = galaxy.spike + gauss() * sd;
  return Star(tile, size, rot, br);
}

fn put_star(i: u32, p: vec3<f32>, flags: u32, u_tau: f32, st: Star) {
  var fl = flags;
  if (st.bright) {
    fl = fl | FLAG_BRIGHT;
  }
  put(i, p, CLS_RSTAR | fl, st.tile, st.size, st.rot, u_tau);
}

fn sample(i: u32) {
  rng_index = i;
  rng_draw = 0u;
  let rmax = galaxy.rmax;
  // an elliptical's old stars are uniformly red, with a gradient of a tenth of a magnitude: with
  // `typeAuto` the radius that sets their tint is compressed (ADR 0110)
  var e_rg = 1.0;
  if ((galaxy.flags & FLAG_TYPE_AUTO) != 0u && galaxy.c_bulge > 0.9 * galaxy.tot) {
    e_rg = 0.3;
  }
  let flags = galaxy.flags;
  let none = vec3<f32>(0.0);

  let u = next() * galaxy.tot;
  // components: 0 bulge, 1 halo, 2 bar, 3 ring, 4 disc
  var comp = 4u;
  if (u < galaxy.c_bulge) {
    comp = 0u;
  } else if (u < galaxy.c_halo) {
    comp = 1u;
  } else if (u < galaxy.c_bar) {
    comp = 2u;
  } else if (u < galaxy.c_ring) {
    comp = 3u;
  }

  if (comp == 0u && (flags & FLAG_SERSIC) != 0u) {
    // a smooth galaxy: an exact Sersic radius, in 2D (v21 parity: app23.js:L223-233)
    let nS = galaxy.sersic_n;
    let rS = galaxy.re * pow(gamma_s(2.0 * nS) / galaxy.sersic_b, nS);
    if (rS > rmax + 0.8) {
      put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
      return;
    }
    let thS = next() * 6.28;
    let xS = rS * cos_f(thS);
    let yS = (rS * sin_f(thS)) * galaxy.bulge_flat;
    let dust = galaxy.dust;
    let re = galaxy.re;
    if (dust > 0.25 && abs(yS - 0.08 * xS) < 0.09 * dust && abs(xS) < 2.2 * re + 0.4) {
      if (next() < 0.85) {
        put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
        return;
      }
    }
    if (dust > 0.3 && abs(yS + 0.04) < 0.05 + 0.03 * dust && abs(xS) < 1.8 * re + 0.6) {
      if (next() < 0.85 * dust) {
        put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
        return;
      }
    }
    let p2 = vec3<f32>(xS, yS, 0.0);
    if (galaxy.star_mix > 0.01 && rS < 2.2 * re) {
      if (next() < 0.09 * galaxy.star_mix) {
        put_star(i, p2, FLAG_SERSIC2D, 0.0, draw_star(false, false));
        return;
      }
    }
    let t = dot_tile();
    let size = dot_base[t] * 0.9;
    var tint_s = 0u;
    if ((flags & FLAG_POP) != 0u) {
      tint_s = tint_of(CLS_OLD, 0u, false, rS * e_rg, 0.0, 0.5, jitter(rS, 91.7, 0.0), jitter(rS, 347.3, 0.61)) << 13u;
    }
    put(i, p2, CLS_OLD | FLAG_SERSIC2D | tint_s, t, size, next() * 6.28, 0.0);
    return;
  }

  var p = vec3<f32>(0.0);
  var arm = 0.0;
  // where young stars and knots are judged (ADR 0130): the arm a little inside this star
  var arm_y = 0.0;
  // a thick-disc star (ADR 0090): faint, old, high above the plane
  var thick_star = false;
  // the clumps' noise where this star is, for the colour plate's patches (ADR 0091)
  var cn_loc = 0.5;
  if (comp == 0u) {
    let a = galaxy.bulge_a;
    var rr = 0.0;
    if ((flags & FLAG_BULGE_SERSIC) != 0u) {
      // a deprojected Sersic bulge (ADR 0076): the mass inside r is a gamma of shape n (3 - p)
      let nB = galaxy.sersic_n;
      let pB = 1.0 - 0.6097 / nB + 0.05463 / (nB * nB);
      let re3 = 1.788 * a; // the projected half-light radius: the 3D half-mass radius is 1.35 of it
      // the cut: 20 scale lengths, or 8 for a thin disc's bulge (ADR 0083)
      let cut = select(20.0, 8.0, (flags & FLAG_THIN_DISC) != 0u);
      rr = re3 * pow(gamma_s(nB * (3.0 - pB)) / galaxy.sersic_b, nB);
      if ((flags & FLAG_THIN_DISC) != 0u) {
        // a star past the cut is left out, not set down on it: clamping piled a ring at the cut
        if (rr > cut * a) {
          put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
          return;
        }
      } else {
        rr = min(rr, cut * a);
      }
    } else {
      let sq = sqrt(min(next(), 0.985));
      rr = (a * sq) / (1.0 - sq);
    }
    let cz = 2.0 * next() - 1.0;
    let ph = TAU * next();
    let sz = sqrt(1.0 - cz * cz);
    p = vec3<f32>((rr * sz) * cos_f(ph), (rr * sz) * sin_f(ph), (rr * cz) * galaxy.bulge_flat);
    // a smooth galaxy is a cigar, not a disc: both short axes are the flat ones (ADR 0094)
    if ((flags & FLAG_PROLATE) != 0u) {
      p.y = p.y * galaxy.bulge_flat;
    }
    if ((flags & FLAG_BULGE_PEANUT) != 0u) {
      // the bulge of a barred galaxy is boxy-peanut (ADR 0076): longer along the bar, thinner across
      // it, and taller either side of the centre than at it
      let t = min(abs(p.x) / (1.1 * galaxy.bar_len), 1.0);
      let w = 1.0 - t;
      p = vec3<f32>(p.x * (1.0 + 0.4 * w), p.y * (1.0 - 0.25 * w), p.z * (1.0 + 3.6 * t * w));
    }
  } else if (comp == 1u) {
    // -1.4 ln(1 - u) rather than -1.4 ln(u): the same distribution, finite at u = 0
    let rh = -1.4 * log(1.0 - next());
    let cz = 2.0 * next() - 1.0;
    let ph = TAU * next();
    let s2 = sqrt(1.0 - cz * cz);
    if (rh > rmax + 0.5) {
      put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
      return;
    }
    p = vec3<f32>((rh * s2) * cos_f(ph), (rh * s2) * sin_f(ph), (rh * cz) * 0.7);
    var stream_star = false;
    if ((flags & FLAG_POP) != 0u && galaxy.n_stream > 0u && next() < 0.22) {
      // a star of a stellar stream (ADR 0090): the halo's stars gather along the arc the stream's
      // strokes draw, a narrow band at the progenitor that fans out along the orbit
      stream_star = true;
      var q = 0u;
      if (galaxy.n_stream > 1u && next() < 0.5) {
        q = 1u;
      }
      let sR = select(galaxy.s0_r, galaxy.s1_r, q == 1u);
      let sSpan = select(galaxy.s0_span, galaxy.s1_span, q == 1u);
      let sA = select(galaxy.s0_a, galaxy.s1_a, q == 1u);
      let sTilt = select(galaxy.s0_tilt, galaxy.s1_tilt, q == 1u);
      let t = next();
      let width = 0.03 + 0.3 * (t * t);
      let ang = sA + sSpan * t;
      let R = sR * (1.0 - 0.25 * t) + (0.45 * gauss()) * width;
      let yy = R * sin_f(ang);
      let z0 = (0.35 * gauss()) * width;
      p = vec3<f32>(R * cos_f(ang), yy * cos_f(sTilt) - z0 * sin_f(sTilt), yy * sin_f(sTilt) + z0 * cos_f(sTilt));
    }
    if (!stream_star && (flags & FLAG_POP) != 0u && next() < 0.14) {
      // a globular cluster (ADR 0090): a tight round swarm at one of six places in the halo
      let k = min(5u, u32(floor(next() * 6.0)));
      let ci = 0xffff0000u + k;
      let cu = 2.0 * rand_f32(galaxy.key, STREAM_STIPPLE, ci, 0u) - 1.0;
      let ct = TAU * rand_f32(galaxy.key, STREAM_STIPPLE, ci, 1u);
      let cq = sqrt(1.0 - cu * cu);
      let cd = 0.9 + 1.7 * rand_f32(galaxy.key, STREAM_STIPPLE, ci, 2u);
      let gx = (cd * cq) * cos_f(ct) + 0.07 * gauss();
      let gy = (cd * cq) * sin_f(ct) + 0.07 * gauss();
      let gz = (cd * cu) * 0.7 + 0.07 * gauss();
      p = vec3<f32>(gx, gy, gz);
    }
  } else if (comp == 2u) {
    let bl = galaxy.bar_len;
    var x = next() * 2.0 - 1.0;
    x = (sign(x) * pow(abs(x), 0.8)) * bl;
    var y = (gauss() * 0.1) * bl;
    let z = gauss() * 0.04;
    p = vec3<f32>(x, y, z);
    if ((flags & FLAG_BAR_ENDS) != 0u && next() < 0.22) {
      // an ansa (ADR 0117): a tight bright knot at each end of the bar, a little past its edge
      let s = select(1.0, -1.0, x < 0.0);
      let ax = s * (bl * 0.96) + (0.05 * bl) * gauss();
      y = (0.06 * bl) * gauss();
      p = vec3<f32>(ax, y, z);
    }
    if ((flags & FLAG_BAR_ARMS) != 0u) {
      // the bar's end hooks toward the arm it feeds (ADR 0129): a quartic past 0.7 of its length,
      // on the side the arm winds to (+y at the +x end, -y at the other)
      let uh = abs(p.x) / bl - BAR_HOOK_U;
      if (uh > 0.0) {
        let t = uh / (1.0 - BAR_HOOK_U);
        let t2 = t * t;
        p.y = p.y + sign(p.x) * ((BAR_TIP_Y * (t2 * t2)) * bl);
      }
    }
  } else if (comp == 3u) {
    // a clumpy ring: the angle accepted against noise, up to 6 tries (app23.js:L243-245)
    var th = 0.0;
    var rt = 0;
    loop {
      th = TAU * next();
      rt = rt + 1;
      if (rt >= 6) {
        break;
      }
      let nz = vnoise_t(cos_f(th) * 2.2, sin_f(th) * 2.2, galaxy.seed, SALT_RING);
      if (!(next() > 0.45 + 0.55 * nz)) {
        break;
      }
    }
    // spiralLit (ADR 0130): 45% of a barred ringed galaxy's ring stars make its outer ring, at 2.19
    // times the inner one (Buta & Combes 1996), wider, and elongated across the bar (R1) or along it
    // (R2) by the seed's low bit
    var outer = false;
    if ((flags & FLAG_OUTER_RING) != 0u) {
      outer = next() < 0.45;
    }
    var R0 = galaxy.ring_r;
    var wr = 0.035;
    if (outer) {
      R0 = min(galaxy.ring_r * 2.19, 3.2);
      wr = 0.06;
    }
    let R = R0 * (1.0 + gauss() * wr);
    let across = (galaxy.seed & 1u) == 0u;
    var ex = 1.0;
    var ey = 1.0;
    if (outer && across) {
      ex = 0.82;
    }
    if (outer && !across) {
      ey = 0.82;
    }
    let z = (gauss() * galaxy.thick) * 0.5;
    p = vec3<f32>((R * cos_f(th)) * ex, (R * sin_f(th)) * ey, z);
  } else {
    var R2 = 0.0;
    var th2 = 0.0;
    let patchy = galaxy.patchy;
    let arms_on = (flags & FLAG_ARMS_ON) != 0u;
    let disc = (flags & FLAG_DISC_AUTO) != 0u;
    // a thin disc packs more of its stars into the arms (ADR 0083)
    var as_ = galaxy.arm_strength;
    if ((flags & FLAG_THIN_DISC) != 0u) {
      as_ = min(as_ * 1.25, 0.95);
    }
    // the root of an arm where it leaves the bar (ADR 0129): a share of the disc's stars set along
    // the arm's first 0.3 of the bar's length, fading outward
    var rooted = false;
    if ((flags & FLAG_BAR_ARMS) != 0u && galaxy.arms >= 1u && next() < BAR_ROOT) {
      let arms = galaxy.arms;
      var k = 0u;
      if (!(next() < 0.5)) {
        k = (arms / 2u) % arms;
      }
      let bl = galaxy.bar_len;
      // the arm leaves the tip near tangent: the root's e-folding is set along the arm's length
      let r0 = galaxy.arm_r0;
      let dr = 0.05 * bl;
      let grad = (arm_phase(r0 + dr, k) - arm_phase(r0, k)) / dr;
      let stretch = sqrt(1.0 + (r0 * grad) * (r0 * grad));
      R2 = r0 + ((BAR_ROOT_L * bl) / stretch) * (-log(1.0 - 0.92 * next()));
      th2 = (arm_phase(R2, k) + (TAU / f32(arms)) * f32(k)) + ((BAR_ROOT_W * bl) * gauss()) / R2;
      rooted = true;
    }
    // a rooted star skips the acceptance loop by starting it spent: an exit test of `rooted || …`
    // doubled SwiftShader's compile of this pipeline past CI's GPU limit
    var tries = select(0, 30, rooted);
    loop {
      if (tries >= 30) {
        break;
      }
      let u1 = next();
      let u2 = next();
      R2 = -log(u1 * u2 + 1e-9);
      th2 = TAU * next();
      tries = tries + 1;
      if (R2 > rmax) {
        continue;
      }
      // a natural disc thins out smoothly past its truncation (ADR 0108)
      if (disc && R2 > 3.5 && next() > 1.0 - ss(3.5, 5.0, R2)) {
        continue;
      }
      if (patchy > 0.0) {
        let nz = vnoise_t((R2 * cos_f(th2)) * 1.4, (R2 * sin_f(th2)) * 1.4, galaxy.seed, SALT_PATCHY);
        if (next() > (1.0 - patchy) + (patchy * pow(nz, 2.2)) * 2.2) {
          continue;
        }
      }
      if (!arms_on) {
        break;
      }
      arm = arm_profile(R2, th2);
      // the share of stars the arms take is held constant with radius (ADR 0108)
      var norm = 1.0;
      if (disc) {
        norm = (1.0 - as_) / ((1.0 - as_) + as_ * arm_mean(R2));
      }
      if (next() < ((1.0 - as_) + as_ * arm) * norm) {
        break;
      }
    }
    if (R2 > rmax) {
      put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
      return;
    }
    // the rooted star's arm (turn 0), then, with spiralLit (ADR 0130), the arm a little inside the
    // star where its young stars and knots are judged, downstream of the arm's dust lane (Egusa et
    // al. 2009, turn 1): one call of arm_profile for both, as SwiftShader inlines every call
    var turn = select(1u, 0u, rooted && arms_on);
    loop {
      if (turn == 1u) {
        arm_y = arm;
        if (!(arm > 0.0 && (flags & FLAG_YOUNG_DOWN) != 0u)) {
          break;
        }
      }
      let a = arm_profile(R2 * select(1.0, 0.95, turn == 1u), th2);
      if (turn == 1u) {
        arm_y = a;
        break;
      }
      arm = a;
      turn = 1u;
    }
    if ((flags & FLAG_POP) != 0u) {
      // clustering (ADR 0090): stars gather in clumps, thinning between them, most in the arms
      let cn = vnoise_t((R2 * cos_f(th2)) * 4.5, (R2 * sin_f(th2)) * 4.5, galaxy.seed, SALT_POP);
      cn_loc = cn;
      let keep = 0.3 + 0.7 * ss(0.3, 0.7, cn);
      if (next() > 1.0 - select(0.45, 0.8, arm > 0.4) * (1.0 - keep)) {
        put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
        return;
      }
    }
    let irr = galaxy.irr;
    if (irr > 0.0) {
      let nz = vnoise_t((R2 * cos_f(th2)) * 1.3, (R2 * sin_f(th2)) * 1.3, galaxy.seed, SALT_IRR);
      if (next() > 0.5 + 1.1 * max(0.0, nz - 0.3)) {
        put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
        return;
      }
    }
    let uz = next();
    var z = -galaxy.thick * log(1.0 - uz);
    if ((flags & FLAG_THIN_DISC) != 0u) {
      // a thin disc (ADR 0083): a tighter scale that flares a little outward, and a tail that stops
      // 85% in a sharp layer, 15% in a thicker one, from the one draw
      let sharp = uz < 0.85;
      let uu = select((uz - 0.85) / 0.15, uz / 0.85, sharp);
      // the thin layer is 0.4 of the thickness, or 0.75 with `typeAuto` (ADR 0110)
      let sc = select(1.5, select(0.4, 0.75, (flags & FLAG_TYPE_AUTO) != 0u), sharp);
      z = -(galaxy.thick * sc * (1.0 + 0.15 * R2)) * log(1.0 - 0.97 * uu);
    }
    if ((flags & FLAG_POP) != 0u && next() < 0.1) {
      z = z * 3.5;
      thick_star = true;
    }
    if (next() < 0.5) {
      z = -z;
    }
    let warp = galaxy.warp;
    if (warp > 0.0 && R2 > 1.8) {
      let dr = R2 - 1.8;
      z = z + ((warp * dr) * dr) * sin_f(th2 - galaxy.warp_a);
    }
    let lop = galaxy.lop;
    let lop_a = galaxy.lop_a;
    p = vec3<f32>(
      R2 * cos_f(th2) + ((lop * R2) * cos_f(lop_a)) * 0.35,
      R2 * sin_f(th2) + ((lop * R2) * sin_f(lop_a)) * 0.35,
      z,
    );
    for (var d = 0u; d < galaxy.n_dust; d++) {
      let D = shape[SHAPE_DUST + d];
      let dx = p.x - D.x * cos_f(D.y);
      let dy = p.y - D.x * sin_f(D.y);
      if (sqrt(dx * dx + dy * dy) < D.z) {
        if (next() < 0.8) {
          put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
          return;
        }
      }
    }
  }

  // spacing (ADR 0090): a star is likelier to stay near its cell's jittered anchor, so the stipple
  // falls on a jittered grid, with no clumps of random coincidence and no lattice to see
  if ((flags & FLAG_POP) != 0u && (comp == 0u || comp >= 3u)) {
    let h = 0.045;
    let cx = i32(floor(p.x / h));
    let cy = i32(floor(p.y / h));
    let cell = u32((cx + 4096) * 8192 + (cy + 4096));
    let ax = (f32(cx) + rand_f32(galaxy.key, STREAM_CLUMPS, cell, 0u)) * h;
    let ay = (f32(cy) + rand_f32(galaxy.key, STREAM_CLUMPS, cell, 1u)) * h;
    let d2 = (p.x - ax) * (p.x - ax) + (p.y - ay) * (p.y - ay);
    let sg = 0.35 * h;
    let kp = exp(-(d2 / ((2.0 * sg) * sg)));
    if (!(next() < 0.3 + 0.7 * kp)) {
      put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
      return;
    }
  }

  // the bar's two dust lanes are a thin slit through the bar and the disc, not the bulge (`barArms`,
  // ADR 0125): a sample in a band 0.02 of the bar's length wide along either lane, in the plane, is
  // dropped with a probability of at most 0.6 that falls off across it
  // a star that survives beside the gap is seen through its dust: the colour plate reddens it
  var lane_red = false;
  if ((flags & FLAG_BAR_ARMS) != 0u && (comp == 2u || comp == 4u)) {
    let bl = galaxy.bar_len;
    let u = abs(p.x) / bl;
    if (u >= 0.1 && u <= 0.92 && abs(p.z) < 0.15 * bl) {
      let s = select(1.0, -1.0, p.x < 0.0);
      var yl = (-s * bl) * (0.07 + 0.08 * (u * u));
      // the lane follows the bar's hooked end, as its drawn lane does (ADR 0129)
      let uh = u - BAR_HOOK_U;
      if (uh > 0.0) {
        let t = uh / (1.0 - BAR_HOOK_U);
        let t2 = t * t;
        yl = yl + s * ((BAR_TIP_Y * (t2 * t2)) * bl);
      }
      let d = abs(p.y - yl);
      // a flat core (the slit) of 0.01 of the bar's length each side, then a Gaussian shoulder
      let c = 0.015 * bl;
      let w = 0.008 * bl;
      let dd = max(d - c, 0.0);
      if (d < c + 3.0 * w && next() < 0.6 * exp(-((dd * dd) / ((2.0 * w) * w)))) {
        put(i, none, CLS_NONE, 0u, 0.0, 0.0, 0.0);
        return;
      }
      // the stars within 0.1 of the bar's length of the lane are seen through its dust
      if (d < 0.1 * bl) {
        lane_red = true;
      }
    }
  }

  // the view culls of the dust lanes (disc) and the carving lines (disc, bar, ring)
  var flags_out = 0u;
  if (comp == 4u) {
    flags_out = FLAG_LANE | FLAG_CARVE;
  } else if (comp >= 2u) {
    flags_out = FLAG_CARVE;
    // `barEnds`: the bar's stars feel the lane cull too, so its dust lanes read as gaps (ADR 0125)
    if (comp == 2u && (flags & FLAG_BAR_ARMS) != 0u) {
      flags_out = flags_out | FLAG_LANE;
    }
  }
  // `spiralLit`: the view tier dims the bulge by the screen law and everything else (halo, bar,
  // ring, disc) by the slab law, with inclination (ADR 0130)
  if ((flags & FLAG_INCL_DIM) != 0u) {
    flags_out = flags_out | select(FLAG_DIM_DISC, FLAG_DIM_BULGE, comp == 0u);
  }
  var u_tau = 0.0;
  if (galaxy.dust > 0.0 && comp != 1u) {
    // the extinction cull's random number, stored for the view tier (app23.js:L262)
    u_tau = next();
    flags_out = flags_out | FLAG_TAU;
  }
  let roll = next();
  let star_mix = galaxy.star_mix;
  if (star_mix > 0.01 && comp != 1u) {
    let Rg = sqrt(p.x * p.x + p.y * p.y);
    var kc = 0.85;
    if (comp == 0u) {
      kc = 0.4;
    } else if (comp == 3u) {
      kc = 1.6;
    } else if (arm > 0.55) {
      kc = 1.35;
    }
    var outer = 1.0;
    if (Rg > 2.1) {
      outer = 0.55;
    }
    if ((flags & FLAG_STARS_SMOOTH) != 0u) {
      // ADR 0077: the arms' share of the stars, and of the bright ones, rises smoothly with the
      // arm profile, and the outer fall-off is a taper rather than two steps
      var yw = 0.0;
      if (comp == 3u) {
        yw = 1.0;
      } else if (comp == 4u) {
        yw = ss(0.3, 0.8, arm);
        kc = 0.85 + 0.5 * yw;
      }
      outer = (1.0 - 0.45 * ss(1.7, 2.5, Rg)) * (1.0 - ss(2.5, 3.0, Rg));
      if (next() < ((0.34 * star_mix) * kc) * outer) {
        put_star(i, p, flags_out, u_tau, draw_star_p(0.05 + select(0.13, 0.2, (flags & FLAG_POP) != 0u) * yw, false));
        return;
      }
    } else if (Rg < 2.7) {
      if (next() < ((0.34 * star_mix) * kc) * outer) {
        put_star(i, p, flags_out, u_tau, draw_star(comp == 3u || (comp == 4u && arm > 0.55), false));
        return;
      }
    }
  }
  if (comp == 4u && arm_y > 0.55 && roll < (galaxy.knots * 0.12) * arm_y) {
    let tile = pool[min(KNOT_POOL - 1u, u32(floor(next() * f32(KNOT_POOL))))];
    let size = (5.0 + 6.0 * next()) * galaxy.pen_dot;
    var tk = 0u;
    if ((flags & FLAG_POP) != 0u) {
      tk = tint_of(CLS_KNOT, comp, false, 0.0, 0.0, 0.5, jitter(roll, 91.7, 0.0), jitter(roll, 347.3, 0.61)) << 13u;
    }
    put(i, p, CLS_KNOT | flags_out | tk, tile, size, next() * 6.28, u_tau);
    return;
  }
  if ((comp == 4u || comp == 3u) && roll > 1.0 - (galaxy.sparkle * 0.012) * (0.4 + arm)) {
    let n = galaxy.n_star_tiles;
    let tile = min(n - 1u, u32(floor(next() * f32(n))));
    let size = 10.0 + 13.0 * next();
    var ts = 0u;
    if ((flags & FLAG_POP) != 0u) {
      ts = tint_of(CLS_STAR, comp, false, 0.0, 0.0, 0.5, jitter(roll, 91.7, 0.0), jitter(roll, 347.3, 0.61)) << 13u;
    }
    put(i, p, CLS_STAR | flags_out | ts, tile, size, next() * 6.28, u_tau);
    return;
  }
  let t = dot_tile();
  var k = 1.0;
  if (comp == 0u) {
    k = 0.85;
  }
  var cls = CLS_DISC;
  if (comp == 0u || comp == 1u || thick_star) {
    cls = CLS_OLD;
  } else if (arm_y > 0.55) {
    cls = CLS_YOUNG;
  }
  if ((flags & FLAG_POP) != 0u && thick_star) {
    k = 0.62;
  } else if ((flags & FLAG_POP) != 0u) {
    // mark character by population (ADR 0090): old stars fine, young ones large and crisp
    if (cls == CLS_OLD) {
      k = k * 0.78;
    } else if (cls == CLS_YOUNG) {
      k = 1.3;
    }
  }
  let size = dot_base[t] * k;
  var tint = 0u;
  if ((flags & FLAG_POP) != 0u && lane_red) {
    // the lane's reddened flank (`barEnds`, ADR 0125): dust-reddened or red-orange, whatever the population
    tint = (1u + u32(floor(jitter(roll, 91.7, 0.0) * 2.0))) << 13u;
  } else if ((flags & FLAG_POP) != 0u) {
    tint = tint_of(cls, comp, thick_star, sqrt(p.x * p.x + p.y * p.y) * e_rg, arm, cn_loc, jitter(roll, 91.7, 0.0), jitter(roll, 347.3, 0.61)) << 13u;
  }
  put(i, p, cls | flags_out | tint, t, size, next() * 6.28, u_tau);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= galaxy.n) {
    return;
  }
  sample(id.x);
}

// Extra sample j: a mark of a ring knot or a clump (app23.js:L282-297), written at n + j. Its
// group is the last whose first sample is at or before j (binary search); its draws are on the
// group's stream, index id * GROUP_STRIDE + local. CPU twin: sampleExtra.
fn sample_extra(j: u32) {
  let i = galaxy.n + j;
  var lo = 0u;
  var hi = galaxy.n_groups;
  while (hi - lo > 1u) {
    let mid = (lo + hi) >> 1u;
    if (groups[mid].first <= j) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  let g = groups[lo];
  let local = j - g.first;
  let ring = (g.tag & 255u) == 0u;
  rng_stream = select(STREAM_CLUMPS, STREAM_RING_KNOTS, ring);
  rng_index = (g.tag >> 8u) * GROUP_STRIDE + local;
  rng_draw = 0u;
  // `spiralLit`: knots, clump marks and their drawn stars sit in the disc and dim with it (ADR 0130)
  let dim = select(0u, FLAG_DIM_DISC, (galaxy.flags & FLAG_INCL_DIM) != 0u);
  if (local >= g.count) {
    // a drawn star: at the ring knot's centre (bright with probability 0.6), or scattered over the
    // clump (the first bright with probability 0.55), always `young` (app23.js:L288, L296)
    var p = g.c;
    var forced = false;
    if (ring) {
      forced = next() < 0.6;
    } else {
      let ss = g.s * 1.3;
      let x = g.c.x + gauss() * ss;
      let y = g.c.y + gauss() * ss;
      p = vec3<f32>(x, y, 0.0);
      if (local - g.count == 0u) {
        forced = next() < 0.55;
      }
    }
    put_star(i, p, dim, 0.0, draw_star(true, forced));
    return;
  }
  let x = g.c.x + gauss() * g.s;
  let y = g.c.y + gauss() * g.s;
  var z = g.c.z;
  if (!ring) {
    z = g.c.z + gauss() * 0.02;
  }
  let p = vec3<f32>(x, y, z);
  if (next() < select(0.25, 0.5, ring)) {
    let tile = pool[min(KNOT_POOL - 1u, u32(floor(next() * f32(KNOT_POOL))))];
    let size = (3.0 + 4.0 * next()) * galaxy.pen_dot;
    put(i, p, CLS_KNOT | dim, tile, size, next() * 6.28, 0.0);
    return;
  }
  let t = dot_tile();
  let k = select(0.8, 0.9, ring) + 0.5 * next();
  put(i, p, CLS_YOUNG | dim, t, dot_base[t] * k, next() * 6.28, 0.0);
}

@compute @workgroup_size(64)
fn extra(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= galaxy.n_extra) {
    return;
  }
  sample_extra(id.x);
}

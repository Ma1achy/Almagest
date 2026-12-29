// Model sampling (the model tier, ADR 0010): one invocation per candidate sample of the bulge,
// halo, bar, ring and disc (or a smooth galaxy's Sersic profile), each with its own bounded
// rejection loop on its own random draws (Stream.stipple, index = sample, draw = local counter),
// classified as a dot (old, disc or young population), a knot, a sparkle star or a drawn star.
// Nothing here depends on the camera: the dust optical depth is culled in compute/project.wgsl
// from the uniform stored in u_tau, so orbiting never re-rolls the stipple (ADR 0004).
//
// Reference: generate (app23.js:L221-273). CPU twin: src/fallback/kernels/stipple.ts, which has
// the same structure, line for line; a change here is a change there (ADR 0014).

// #import "common/rng.wgsl"
// #import "common/math.wgsl"
// #import "common/noise-table.wgsl"
// #import "common/stipple-types.wgsl"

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
  s0_w: f32,
  s0_o: f32,
  s1_w: f32,
  s1_o: f32,
  core_rb: f32,
  core_g: f32,
  core_ls: f32,
  iso_a4: f32,
  grad_re: f32,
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
fn arm_taper() -> f32 {
  if ((galaxy.flags & FLAG_DISC_AUTO) != 0u) {
    return 1.0;
  }
  return 0.4;
}

// the arm density averaged over the angle at radius R (`discAuto`, ADR 0108): the sampler divides its
// acceptance by this so the radial profile stays exponential where the arms end. Twin of `armMean`.
fn arm_mean(R: f32) -> f32 {
  let arms = galaxy.arms;
  if (arms < 1u) {
    return 0.0;
  }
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

// armProfile(R, th) (app23.js:L132-144): the arm density, with spurs and flocculence.
fn arm_profile(R: f32, th: f32) -> f32 {
  let arms = galaxy.arms;
  if (arms < 1u) {
    return 0.0;
  }
  let per = TAU / f32(arms);
  let half = per / 2.0;
  let w = galaxy.arm_width;
  let w2 = w * w;
  var fv = 0.0;
  let taper = arm_taper();
  for (var k = 0u; k < arms; k++) {
    let a = (k % galaxy.n_var_arms) * 2u + SHAPE_ARMS;
    let s0 = shape[a];
    let rmax = s0.w;
    if (R > rmax + taper) {
      continue;
    }
    let d = wrap_pi((th - arm_phase(R, k)) - per * f32(k));
    let x = d / half;
    var gk = exp(-(x * x) / w2) * s0.y;
    if (R > rmax) {
      gk = gk * max(0.0, 1.0 - (R - rmax) / taper);
    }
    if (gk > fv) {
      fv = gk;
    }
  }
  for (var i = 0u; i < galaxy.n_spurs; i++) {
    let sp = shape[SHAPE_SPURS + i];
    let sk = sp.x;
    let R0 = sp.y;
    let len = sp.z;
    let pk = sp.w;
    if (R < R0 || R > R0 + len) {
      continue;
    }
    let base = arm_phase(R0, u32(sk)) + per * sk;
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
    let n = vnoise_t(R * 2.2 + 11.0, (th - arm_phase(R, 0u)) * 1.6, galaxy.seed, SALT_FLOCC);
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

// `jitter` that no fused multiply-add can round differently: fract(fract(x k) + o) (ADR 0131).
// CPU twin: exactJitter.
fn exact_jitter(x: f32, k: f32, o: f32) -> f32 {
  return fract(fract(x * k) + o);
}

fn tint_at(T: f32, lo: f32, hi: f32) -> u32 {
  return u32(min(hi, max(lo, floor(T + 0.5))));
}

// `mergerLit` (ADR 0131): a core's inner density slope, and the incomplete gamma's series
// S(x) = sum_{j<24} x^j / ((k+1)...(k+j)) (CPU twin: coreSeries)
const CORE_GAMMA: f32 = 0.1;
fn core_series(x: f32, k: f32) -> f32 {
  var t = 1.0;
  var sum = 1.0;
  for (var j = 1u; j < 24u; j++) {
    t = (t * x) / (k + f32(j));
    sum = sum + t;
  }
  return sum;
}

// `mergerLit` (ADR 0131): an elliptical's old stars redden toward the centre, 0.071 mag of g−r a dex
// at 0.08 mag a ramp step. CPU twin: ellipticalTint.
fn elliptical_tint(rad: f32, re: f32, j1: f32, j2: f32) -> u32 {
  let sc = (j1 + j2) - 1.0;
  let lg = min(1.0, max(-2.0, log(max(rad / re, 1e-6)) * 0.4342945));
  let T = (3.6 + 0.8875 * lg) + 1.1 * sc;
  return tint_at(T, 2.0, 8.0);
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
    let u_th = next();
    let thS = u_th * 6.28;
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
      // the scatter hashes the angle's draw, exact on both engines, not the radius (ADR 0131)
      tint_s = tint_of(CLS_OLD, 0u, false, rS * e_rg, 0.0, 0.5, exact_jitter(u_th, 91.7, 0.0), exact_jitter(u_th, 347.3, 0.61)) << 13u;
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
      let kB = nB * (3.0 - pB);
      let gv = gamma_s(kB);
      rr = re3 * pow(gv / galaxy.sersic_b, nB);
      // `mergerLit` (ADR 0131): a giant's core, a star inside the break set down where a core of
      // density r^-gamma holds its share of the break's mass (CPU twin: stipple.ts)
      if (galaxy.core_rb > 0.0 && gv < galaxy.core_g) {
        let lnU = ((kB * log(gv / galaxy.core_g)) + (galaxy.core_g - gv)) + (log(core_series(gv, kB)) - galaxy.core_ls);
        rr = galaxy.core_rb * exp(lnU / (3.0 - CORE_GAMMA));
      }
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
    // `mergerLit`: boxy or disky isophotes, r (1 + a4 cos 4θ) with θ from the long axis
    var iso = 1.0;
    if (galaxy.iso_a4 != 0.0) {
      let cx = sz * cos_f(ph);
      let c2 = cx * cx;
      iso = 1.0 + galaxy.iso_a4 * (((8.0 * (c2 * c2)) - (8.0 * c2)) + 1.0);
    }
    rr = rr * iso;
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
      let sW = select(galaxy.s0_w, galaxy.s1_w, q == 1u);
      let sO = select(galaxy.s0_o, galaxy.s1_o, q == 1u);
      var t = next();
      var width = 0.03 + 0.3 * (t * t);
      var R0 = sR * (1.0 - 0.25 * t);
      if (sW > 0.0) {
        // `mergerLit` (ADR 0131): both arms (t < 0 leads), a constant width from the tidal radius,
        // the leading arm inside the orbit and the trailing arm outside. CPU twin: stipple.ts.
        t = 2.0 * t - 1.0;
        width = sW;
        R0 = sR + sign(t) * min(1.0, abs(t) / 0.1) * sO;
      }
      let ang = sA + sSpan * t;
      let R = R0 + (0.45 * gauss()) * width;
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
      if (arms_on) {
        arm = arm_profile(R2, th2);
      }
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
    // spiralLit (ADR 0130): young stars and knots downstream of the arm's dust lane (Egusa et al. 2009)
    arm_y = arm;
    if (arm > 0.0 && (flags & FLAG_YOUNG_DOWN) != 0u) {
      arm_y = arm_profile(R2 * 0.95, th2);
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
  } else if ((flags & FLAG_POP) != 0u && comp == 0u && galaxy.grad_re > 0.0) {
    tint = elliptical_tint(sqrt((p.x * p.x + p.y * p.y) + p.z * p.z), galaxy.grad_re, jitter(roll, 91.7, 0.0), jitter(roll, 347.3, 0.61)) << 13u;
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

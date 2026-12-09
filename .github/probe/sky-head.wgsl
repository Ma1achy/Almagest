// The deep field and the foreground stars (skyParts, app23.js:L878-912), view tier. CPU twin:
// src/fallback/kernels/sky.ts, function for function; the catalogue is src/model/sky.ts.
//
// Entry points, in dispatch order:
//   sky_cull   one background galaxy of the catalogue through the perspective camera (CAM 30):
//              dropped when nearer than 2 units to the camera or within 0.8 magnification, off the
//              plate by more than 120 zoom/84 px, or bigger than 140 px; else its plate position,
//              magnification, apparent radius and dot count np = clamp(2.2 appR, 10, 150) go to
//              `vis_in` (as an Instance: pos q, layer b, alpha k, m = (appR, np)) and its key to
//              `keys` for the compaction (compute/scan.wgsl, one class, in catalogue order);
//   sky_dots   one dot slot of a visible galaxy (slot = g * 150 + j): a point of a small 3D galaxy
//              (a bulge fraction, else a disc with half its points on two logarithmic arms and a
//              thin z) in its own plane, projected with the perspective camera, a dots sprite
//              (L891-899); numbers from the `skyDots` stream, index b * 256 + j. A slot past np is
//              a zero instance (it draws nothing);
//   rows_sky   one row of the dynamic vector set of the galaxies' drawings (row = g * 3 + a): the
//              drawing laid on the same plane at pen scale 0.42 (orient, sheared round the mass
//              when `massive`, an `arms` drawing copied na times: L901-904), for compute/vector-expand;
//   sky_fg     one foreground star: a sprite, or a zero instance when it is culled (L908-912).
//
// The lens (`lensField`, ADR 0097): with it on, `lens_image` puts a plate point at its primary
// image through the main plane's lens (damped Newton on the lens equation) and gives the map that
// stretches a shape there by A^-1; the dots and the drawings' rows go through it. v21 only sheared
// the drawings (LENSWL, L1273-1278). CPU twin: src/fallback/kernels/sky.ts `lensImage`.

// The camera of the view tier: the View uniform and the one rotation every stage uses, the
// twin of src/view/camera.ts (VIEW_LAYOUT, rotFwd, toScreen, perspective). The trigonometry is
// evaluated once on the CPU and rounded to f32 (viewDesc), so both engines start from the same
// numbers. Galaxy frame: x, y in the disc, z up its axis. View frame: x right, y down the plate,
// z towards the viewer.

struct View {
  cos_i: f32,
  sin_i: f32,
  cos_az: f32,
  sin_az: f32,
  cos_pa: f32,
  sin_pa: f32,
  winding: f32,
  // plate units per galaxy unit: 84 * zoom (app23.js:L1227)
  scale: f32,
  cx: f32,
  cy: f32,
  dust: f32,
  // the galaxy's own perspective, 1 / camera distance (ADR 0084); 0 is orthographic
  persp: f32,
  n: u32,
  cap: u32,
  pad1: u32,
  pad2: u32,
}

// the deep field's camera distance on the view axis (app23.js:L857)
const CAM_DISTANCE: f32 = 30.0;

// rotFwd (app23.js:L440): mirror x by the winding, orbit by az about the galaxy's axis, tilt by
// incl about x.
fn rot_fwd(v: View, p: vec3<f32>) -> vec3<f32> {
  let x0 = p.x * v.winding;
  let x = x0 * v.cos_az - p.y * v.sin_az;
  let ya = x0 * v.sin_az + p.y * v.cos_az;
  return vec3<f32>(x, ya * v.cos_i - p.z * v.sin_i, ya * v.sin_i + p.z * v.cos_i);
}

// The orthographic galaxy (project, app23.js:L153): view-frame x, y -> plate, rolled by pa.
fn to_plate(v: View, q: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(
    v.cx + (q.x * v.cos_pa - q.y * v.sin_pa) * v.scale,
    v.cy + (q.x * v.sin_pa + q.y * v.cos_pa) * v.scale,
  );
}

// toScreen (app23.js:L860) with a perspective factor k.
fn to_screen(v: View, q: vec2<f32>, k: f32) -> vec2<f32> {
  let f = v.scale * k;
  return vec2<f32>(
    v.cx + (q.x * v.cos_pa - q.y * v.sin_pa) * f,
    v.cy + (q.x * v.sin_pa + q.y * v.cos_pa) * f,
  );
}

// The galaxy's own depth factor for a view-frame depth (ADR 0084): 1 when `persp` is 0. A positive
// `persp` is full perspective (the offsets scale too); a negative one only scales the marks.
fn persp_k(v: View, depth: f32) -> f32 {
  if (v.persp == 0.0) {
    return 1.0;
  }
  return 1.0 / max(1.0 - depth * abs(v.persp), 0.3);
}

// The marks' shrink as the view zooms out (ADR 0084): 1 at zoom 1 and above.
fn persp_zoom(v: View) -> f32 {
  if (v.persp == 0.0) {
    return 1.0;
  }
  return min(1.0, pow(v.scale / 84.0, 0.35));
}

// The deep field's perspective factor for a view-frame depth (app23.js:L884).
fn perspective_k(depth: f32) -> f32 {
  return CAM_DISTANCE / (CAM_DISTANCE - depth);
}

// The instance layout shared by compute (writers) and render (readers). It is the reference's
// row [x, y, tile, alpha, m0, m1, m2, m3] (app23.js:L160, L171), with the tile as a u32 layer.
// The TypeScript twin is INSTANCE_LAYOUT in src/marks/instance.ts; tests/unit/layout.test.ts
// checks that the two agree.

struct Instance {
  // centre, in plate units (800 x 800, y down)
  pos: vec2<f32>,
  // the drawing: a layer of the atlas's texture array
  layer: u32,
  // ink alpha
  alpha: f32,
  // 2x2 affine, column-major as GLSL mat2: corner (cx, cy) maps to (m.x cx + m.z cy, m.y cx + m.w cy)
  m: vec4<f32>,
}

// A placed vector drawing (VINST_LAYOUT in src/model/vectors.ts, 96 bytes), read by
// compute/vector-expand.wgsl and written by compute/dyn-rows.wgsl for the dynamic sets of M7
// (src/model/dynvec.ts: the drawn stars, the deep field's drawings).

struct VInst {
  // tile -> plate px, column-major
  m: vec4<f32>,
  t: vec2<f32>,
  // pen scale
  ps: f32,
  // sqrt |det m|, the dots' and blobs' scale
  sc: f32,
  // warp parameters: rewind (dk, flip, 0, 0); post (cx, cy, tx, ty): c + t + S (q - c); tide
  // (galaxy, R2, 0, 0); tide on the screen (mWarp) (galaxy, flip, 0, 0)
  w: vec4<f32>,
  // post: the affine S, column-major
  w2: vec4<f32>,
  drawing: u32,
  warp: u32,
  cap_first: u32,
  dot_first: u32,
  blob_first: u32,
  // 1: the instance is not drawn (a lensed image that was rejected: compute/lens-query.wgsl)
  pad0: u32,
  pad1: u32,
  pad2: u32,
}

// the drawing of an inactive row of a dynamic set, and the guard of the expansion: a slot beyond a
// drawing's own segments, dots or blobs expands to nothing
const INACTIVE: u32 = 0xffffffffu;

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
  if (sign < 0.0) {
    return -y;
  }
  return y;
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
  if (sign < 0.0) {
    return -y;
  }
  return y;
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
  if (w == 0u) {
    return noise_corner(ix, iy, seed, salt);
  }
  let x0 = bitcast<i32>(noise_tab[h]);
  let y0 = bitcast<i32>(noise_tab[h + 1u]);
  let th = noise_tab[h + 3u];
  let o = noise_tab[h + 4u];
  return bitcast<f32>(noise_tab[o + wrap_i(iy - y0, th) * w + wrap_i(ix - x0, w)]);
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

// The hand wobble (distort): the reference's screen map SM (app23.js:L162-168), the twin of
// smWarp in src/view/warp.ts. A point in plate units moves by d0 * (noise - 0.5) on each axis,
// d0 = distort * 26, along lattice noise at v21's scale (0.011) and offsets, with a fixed lattice
// key (the same field for every seed, as v21's). d0 = 0 is the identity.



const WOBBLE_SCALE: f32 = 0.011;
const WOBBLE_KEY: u32 = 0u;
// NoiseSalt.wobbleX, wobbleY (src/core/noise.ts)
const SALT_WOBBLE_X: u32 = 9u;
const SALT_WOBBLE_Y: u32 = 10u;

fn sm_warp(p: vec2<f32>, d0: f32) -> vec2<f32> {
  if (!(d0 > 0.0)) {
    return p;
  }
  let xs = p.x * WOBBLE_SCALE;
  let ys = p.y * WOBBLE_SCALE;
  let nx = vnoise_t(xs + 3.1, ys + 7.7, WOBBLE_KEY, SALT_WOBBLE_X) - 0.5;
  let ny = vnoise_t(xs + 11.3, ys - 2.9, WOBBLE_KEY, SALT_WOBBLE_Y) - 0.5;
  return vec2<f32>(p.x + d0 * nx, p.y + d0 * ny);
}

// The deep field's lens (`lensField`, ADR 0097): the halos as the lens passes pack them, the damped
// Newton solve of the lens equation, and the primary image of a plate point. Shared by
// compute/sky.wgsl (the dots, and the drawings' rows) and compute/vector-expand.wgsl (a lensed
// drawing's every vertex, `WARP_LENS`, ADR 0101). The uniform is declared here, at binding 32 of
// every shader that imports this file.
// CPU twin: src/fallback/kernels/sky.ts `lensImage`.

const PLATE_HALF: f32 = 400.0;

// the deep field's lens: the halos as the lens passes pack them (three vec4 each: x y cos sin |
// q s e kk | b q_raw 0 0): the first plane's `n` (at most 12), then the second plane's `n2` behind
// it (`lens2R`, ADR 0105), `db` px behind the lens plane
struct LensZ {
  on: u32,
  n: u32,
  n2: u32,
  db: f32,
  // the source plane's strength, the shear's g, cos 2 phi, sin 2 phi
  f: f32,
  g: f32,
  c2: f32,
  s2: f32,
  // cos and sin of the position angle, pixels per lens unit
  cs: vec4<f32>,
  halos: array<vec4<f32>, 48>,
}

@group(0) @binding(32) var<uniform> lensz: LensZ;

const LENS_STEPS: u32 = 5u;
const LENS_STEPS_SIDE: u32 = 10u;
const LENS_DET_MIN: f32 = 0.15;
const LENS_DET_MAP_NAT: f32 = 0.05;
const LENS_STEP_MAX: f32 = 0.4;
const LENS_H: f32 = 0.01;
const LENS_CONV: f32 = 0.005;
const LENS_SEP: f32 = 0.05;

// the unscaled deflection of the halos lo .. hi (the shear on the first plane only)
fn plane_deflect(x: f32, y: f32, lo: u32, hi: u32, shear: bool) -> vec2<f32> {
  var ax = 0.0;
  var ay = 0.0;
  for (var k = lo; k < hi; k++) {
    let h0 = lensz.halos[3u * k];
    let h1 = lensz.halos[3u * k + 1u];
    let ca = h0.z;
    let sa = h0.w;
    let dx = x - h0.x;
    let dy = y - h0.y;
    let u = dx * ca + dy * sa;
    let v = -dx * sa + dy * ca;
    let q = h1.x;
    let s = h1.y;
    let e = h1.z;
    let kk = h1.w;
    let q2 = q * q;
    let ps = sqrt(q2 * (s * s + u * u) + v * v);
    let au = kk * atan(e * u / (ps + s));
    let t = clamp(e * v / (ps + q2 * s), -0.999999, 0.999999);
    let av = kk * (0.5 * log((1.0 + t) / (1.0 - t)));
    ax = ax + (au * ca - av * sa);
    ay = ay + (au * sa + av * ca);
  }
  if (shear) {
    ax = ax + lensz.g * (lensz.c2 * x + lensz.s2 * y);
    ay = ay + lensz.g * (lensz.s2 * x - lensz.c2 * y);
  }
  return vec2<f32>(ax, ay);
}

// `kz` scales the lens for the object's depth (`lens_depth_k`, ADR 0102). With a second plane behind
// the first (ADR 0105) the ray is traced through both: the source's distance comes back from `kz`,
// the first plane's bend carries the ray to the second, and the second bends it by how far behind
// it the source lies. Twin of `defl` in src/fallback/kernels/lens-sky.ts `lensSetup`.
const LENS_CAM_D: f32 = 30.0;
const LENS_FAR_Z: f32 = 240.0;
fn sky_deflect(x: f32, y: f32, kz: f32) -> vec2<f32> {
  let a = plane_deflect(x, y, 0u, lensz.n, true) * lensz.f;
  let ga = a * kz;
  if (lensz.n2 == 0u || kz <= 0.0) {
    return ga;
  }
  let s_far = LENS_FAR_Z / (LENS_CAM_D + LENS_FAR_Z);
  let ds = LENS_CAM_D / (1.0 - kz * s_far);
  let d_b = LENS_CAM_D + lensz.db;
  if (ds <= d_b) {
    return ga;
  }
  let prop = (d_b - LENS_CAM_D) / d_b;
  let xb = vec2<f32>(x, y) - prop * a / s_far;
  let b = plane_deflect(xb.x, xb.y, lensz.n, lensz.n + lensz.n2, false) * lensz.f;
  let sb = (ds - d_b) / ds;
  let k2 = sb / ((LENS_FAR_Z - lensz.db) / (LENS_CAM_D + LENS_FAR_Z));
  return ga + b * k2;
}

// 1 - d alpha at (x, y), as (A11, A12, A21, A22), by finite differences
fn lens_jac(x: f32, y: f32, a: vec2<f32>, kz: f32) -> vec4<f32> {
  let ax = sky_deflect(x + LENS_H, y, kz);
  let ay = sky_deflect(x, y + LENS_H, kz);
  return vec4<f32>(
    1.0 - (ax.x - a.x) / LENS_H,
    -((ay.x - a.x) / LENS_H),
    -((ax.y - a.y) / LENS_H),
    1.0 - (ay.y - a.y) / LENS_H,
  );
}

fn lens_det_floor(A: vec4<f32>, fl: f32) -> f32 {
  let d = A.x * A.w - A.y * A.z;
  if (abs(d) < fl) {
    if (d < 0.0) {
      return -fl;
    }
    return fl;
  }
  return d;
}

fn lens_det(A: vec4<f32>) -> f32 {
  return lens_det_floor(A, LENS_DET_MIN);
}

// How much of the lens an object at view depth z (the lens plane is z = 0; the camera is at
// CAM_DISTANCE; smaller z is farther behind) feels: the ratio of the lens-source to the camera-source
// distance, D_ls / D_s = -z / (CAM_DISTANCE - z), over its value for the far field (z = -SKY_RMAX), so
// the far field keeps the strength it had, a nearer source feels less, and one in front of the lens
// plane none (ADR 0102). Twin of `lensDepthK` in src/fallback/kernels/lens-sky.ts.
fn lens_depth_k(z: f32) -> f32 {
  if (z >= 0.0) {
    return 0.0;
  }
  let s = -z / (LENS_CAM_D - z);
  let s_far = LENS_FAR_Z / (LENS_CAM_D + LENS_FAR_Z);
  return min(s / s_far, 1.0);
}

// the primary image of a plate point: xy its place, and the plate-space map (column-major) that
// takes a shape at the source to its image
struct LensImg {
  pos: vec2<f32>,
  m: vec4<f32>,
}

// the source of a plate point in lens units
fn lens_beta(p: vec2<f32>) -> vec2<f32> {
  let cw = lensz.cs.x;
  let sw = lensz.cs.y;
  let sc = lensz.cs.z;
  let dx = (p.x - PLATE_HALF) / sc;
  let dy = (p.y - PLATE_HALF) / sc;
  return vec2<f32>(dx * cw + dy * sw, -dx * sw + dy * cw);
}

// damped Newton steps on theta - alpha(theta) = beta from t0 (twin of `newton`)
fn lens_newton(b: vec2<f32>, t0: vec2<f32>, kz: f32) -> vec2<f32> {
  return lens_newton_n(b, t0, kz, LENS_STEPS);
}

fn lens_newton_n(b: vec2<f32>, t0: vec2<f32>, kz: f32, steps: u32) -> vec2<f32> {
  var t = t0;
  for (var i = 0u; i < steps; i++) {
    let a = sky_deflect(t.x, t.y, kz);
    let A = lens_jac(t.x, t.y, a, kz);
    let r = t - a - b;
    let det = lens_det(A);
    var st = vec2<f32>(A.w * r.x - A.y * r.y, -(A.z * r.x) + A.x * r.y) / det;
    let sl = length(st);
    if (sl > LENS_STEP_MAX) {
      st = st * (LENS_STEP_MAX / sl);
    }
    t = t - st;
  }
  return t;
}

// the primary image of a plate point in lens units: theta, and beta
fn lens_solve(p: vec2<f32>, kz: f32) -> vec4<f32> {
  let b = lens_beta(p);
  let a0 = sky_deflect(b.x, b.y, kz);
  return vec4<f32>(lens_newton(b, b + a0, kz), b);
}

// the roots of the lens equation other than the primary image, in a fixed order (`lensAuto`; twin of
// `otherRoots`): Newton from v21's counter seed, straight across the ring from the primary image and
// a quarter turn either way round it, kept when the equation holds to LENS_CONV and the root is
// LENS_SEP from the primary image and the roots kept before it. Root number `idx` (0 the counter-
// image, 1 and 2 the side images): xy its theta, z 1 when there is one.
fn lens_other_root(b: vec2<f32>, a0: vec2<f32>, prim: vec2<f32>, kz: f32, idx: u32) -> vec3<f32> {
  var k0 = vec2<f32>(0.0);
  var k1 = vec2<f32>(0.0);
  var n = 0u;
  for (var s = 0u; s < 4u; s++) {
    var seed = b - a0;
    if (s == 1u) {
      seed = -prim;
    } else if (s == 2u) {
      seed = vec2<f32>(-prim.y, prim.x);
    } else if (s == 3u) {
      seed = vec2<f32>(prim.y, -prim.x);
    }
    let t = lens_newton_n(b, seed, kz, LENS_STEPS_SIDE);
    let a = sky_deflect(t.x, t.y, kz);
    var ok = length(t - a - b) < LENS_CONV && length(t - prim) > LENS_SEP;
    if (n > 0u && length(t - k0) <= LENS_SEP) {
      ok = false;
    }
    if (n > 1u && length(t - k1) <= LENS_SEP) {
      ok = false;
    }
    if (ok) {
      if (n == idx) {
        return vec3<f32>(t, 1.0);
      }
      if (n == 0u) {
        k0 = t;
      } else {
        k1 = t;
      }
      n = n + 1u;
    }
  }
  return vec3<f32>(0.0);
}

// the counter-image of a plate point (ADR 0103): xy its theta, z 1 when there is one (the lens
// equation holds to LENS_CONV and it is LENS_SEP away from the primary image), else 0. With
// `lensAuto` (lensz.on == 2) it is the first of `lens_other_root`.
fn lens_counter(p: vec2<f32>, kz: f32) -> vec3<f32> {
  let b = lens_beta(p);
  let a0 = sky_deflect(b.x, b.y, kz);
  let prim = lens_newton(b, b + a0, kz);
  if (lensz.on == 2u) {
    return lens_other_root(b, a0, prim, kz, 0u);
  }
  let t = lens_newton(b, b - a0, kz);
  let a = sky_deflect(t.x, t.y, kz);
  let res = length(t - a - b);
  let sep = length(t - prim);
  var ok = 0.0;
  if (res < LENS_CONV && sep > LENS_SEP) {
    ok = 1.0;
  }
  return vec3<f32>(t, ok);
}

// the central image of a plate point (`lensAuto`, ADR 0128; twin of `lensCentral`): Newton from the
// lens centre, kept when the equation holds to LENS_CONV and it is LENS_SEP from the primary image
// and the other roots. xy its theta, z 1 when there is one.
fn lens_central(p: vec2<f32>, kz: f32) -> vec3<f32> {
  let b = lens_beta(p);
  let a0 = sky_deflect(b.x, b.y, kz);
  let prim = lens_newton(b, b + a0, kz);
  let t = lens_newton_n(b, vec2<f32>(0.0), kz, LENS_STEPS_SIDE);
  let a = sky_deflect(t.x, t.y, kz);
  var ok = length(t - a - b) < LENS_CONV && length(t - prim) > LENS_SEP;
  for (var i = 0u; i < 3u; i++) {
    let o = lens_other_root(b, a0, prim, kz, i);
    if (o.z > 0.5 && length(t - o.xy) <= LENS_SEP) {
      ok = false;
    }
  }
  if (ok) {
    return vec3<f32>(t, 1.0);
  }
  return vec3<f32>(0.0);
}

// root `idx` other than the primary image (0 the counter-image, 1 and 2 the side images, 3 the
// central image): a lensed drawing's rows at each go through it vertex by vertex (twin of `lensRoot`)
fn lens_root(p: vec2<f32>, kz: f32, idx: u32) -> vec3<f32> {
  if (idx >= 3u) {
    return lens_central(p, kz);
  }
  if (idx == 0u) {
    return lens_counter(p, kz);
  }
  return lens_side(p, kz, idx - 1u);
}

// the side images of a plate point (`lensAuto`, ADR 0120/0126; twin of `lensSide`): `which` 0 and 1
// are the second and third of `lens_other_root`
fn lens_side(p: vec2<f32>, kz: f32, which: u32) -> vec3<f32> {
  let b = lens_beta(p);
  let a0 = sky_deflect(b.x, b.y, kz);
  let prim = lens_newton(b, b + a0, kz);
  return lens_other_root(b, a0, prim, kz, 1u + which);
}

fn lens_place(t: vec2<f32>) -> vec2<f32> {
  let cw = lensz.cs.x;
  let sw = lensz.cs.y;
  let sc = lensz.cs.z;
  return vec2<f32>(PLATE_HALF + sc * (t.x * cw - t.y * sw), PLATE_HALF + sc * (t.x * sw + t.y * cw));
}

// where a plate point's primary image sits (the dots)
fn lens_pos(p: vec2<f32>, kz: f32) -> vec2<f32> {
  return lens_place(lens_solve(p, kz).xy);
}

fn lens_image(p: vec2<f32>, kz: f32) -> LensImg {
  return lens_image_at(lens_solve(p, kz).xy, kz);
}

// the image at theta t: its plate place and the map A^-1
fn lens_image_at(t: vec2<f32>, kz: f32) -> LensImg {
  let cw = lensz.cs.x;
  let sw = lensz.cs.y;
  let A = lens_jac(t.x, t.y, sky_deflect(t.x, t.y, kz), kz);
  // `lensAuto` (lensz.on == 2) lets the image map stretch further, |mu| up to 20
  var fl = LENS_DET_MIN;
  if (lensz.on == 2u) {
    fl = LENS_DET_MAP_NAT;
  }
  let det = lens_det_floor(A, fl);
  let M11 = A.w / det;
  let M12 = -A.y / det;
  let M21 = -A.z / det;
  let M22 = A.x / det;
  let S11 = cw * (M11 * cw - M12 * sw) - sw * (M21 * cw - M22 * sw);
  let S12 = cw * (M11 * sw + M12 * cw) - sw * (M21 * sw + M22 * cw);
  let S21 = sw * (M11 * cw - M12 * sw) + cw * (M21 * cw - M22 * sw);
  let S22 = sw * (M11 * sw + M12 * cw) + cw * (M21 * sw + M22 * cw);
  return LensImg(lens_place(t), vec4<f32>(S11, S21, S12, S22));
}



struct SkyU {
  n_bg: u32,
  n_fg: u32,
  key: u32,
  n_dot_pool: u32,
  // the most galaxies a view holds
  vis_cap: u32,
  massive: u32,
  wobble: f32,
  // `skyAuto`: the host's extent in view scales, within which the deep field thins (0 = off)
  thin: f32,
  // the rows' strides of the drawings (src/model/dynvec.ts)
  stride_c: u32,
  stride_d: u32,
  stride_b: u32,
  // `skyLit` (ADR 0132): 1 draws the deep field and its lenses by the literature
  lit: u32,
}

const WARP_LENS: u32 = 5u;
const WARP_LENS_COUNTER: u32 = 6u;
const STREAM_SKY_DOTS: u32 = 17u;
const KNOT_POOL: u32 = 24u;
const DOTS_PER_GALAXY: u32 = 150u;
// the magnified copies of a lensed dot's image (SKY_LENS_EXTRA, ADR 0107)
const LENS_EXTRA: u32 = 3u;
// the side images of a lensed dot under `lensAuto` (SKY_LENS_SIDE, ADR 0120)
const LENS_SIDE: u32 = 3u;
// the central image's least keep probability (LENS_CENTRAL_MIN, ADR 0128)
const LENS_CENTRAL_MIN: f32 = 0.12;
// a disc's largest last radius, the scale of the packed one (LIT_DISC_MAX, ADR 0132)
const LIT_DISC_MAX: f32 = 1.6;
// a lit star's core and spikes (LIT_SPIKE_*, LIT_DOT_FILL, ADR 0132)
const LIT_SPIKE_SLOTS: u32 = 9u;
const LIT_SPIKE_W: f32 = 1.3;
const LIT_SPIKE_LEN: f32 = 0.5;
const LIT_SPIKE_SHORT: f32 = 0.45;
const LIT_SPIKE_TILE: u32 = 18u;
const LIT_DOT_FILL: f32 = 0.55;
// a lit galaxy smaller than this (apparent radius, px) is its tinted dots only (LIT_DRAWN_MIN)
const LIT_DRAWN_MIN: f32 = 6.0;
const DOT_STRIDE: u32 = 256u;
const ARMS_FLAG: u32 = 0x80000000u;
// a smooth drawing keeps half its width edge-on (`skyAuto`)
const SMOOTH_FLAG: u32 = 0x40000000u;
const CLS_KEEP: u32 = 0u;
const CLS_DROP: u32 = 255u;
const PLATE_W: f32 = 800.0;

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> su: SkyU;
// per galaxy 3 vec4: (w, rad), (n, spin), (item bits, na, bulge, 0)
@group(0) @binding(2) var<storage, read> bg: array<vec4<f32>>;
// per foreground star 2 vec4: (w, size), (rot, tile bits, 0, 0)
@group(0) @binding(3) var<storage, read> fg: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> items: array<u32>;
@group(0) @binding(5) var<storage, read> pool: array<u32>;
@group(0) @binding(6) var<storage, read> dot_base: array<f32>;
@group(0) @binding(7) var<storage, read_write> vis_in: array<Instance>;
@group(0) @binding(8) var<storage, read_write> keys: array<u32>;
@group(0) @binding(9) var<storage, read> vis: array<Instance>;
@group(0) @binding(10) var<storage, read> vargs: array<u32>;
@group(0) @binding(11) var<storage, read_write> dots_out: array<Instance>;
@group(0) @binding(12) var<storage, read_write> fg_out: array<Instance>;
@group(0) @binding(13) var<storage, read_write> inst: array<VInst>;
// `skyLit` (ADR 0132): the foreground stars' cores and spikes, LIT_SPIKE_SLOTS per star
@group(0) @binding(14) var<storage, read_write> spike_out: array<Instance>;

// toView (app23.js:L859): the orbit and tilt without the mirror
fn to_view(w: vec3<f32>) -> vec3<f32> {
  let x = w.x * view.cos_az - w.y * view.sin_az;
  let y = w.x * view.sin_az + w.y * view.cos_az;
  return vec3<f32>(x, y * view.cos_i - w.z * view.sin_i, y * view.sin_i + w.z * view.cos_i);
}

fn sky_screen(v: vec3<f32>, k: f32) -> vec2<f32> {
  return to_screen(view, v.xy, k);
}

// `skyAuto`: the deep field thins where the host's own stars hide it, by the host's surface density
// at the plate point (disc exp(-R) plus a bulge, R the face-on radius through the projected disc's
// axes, thickness floored); a galaxy's own number decides which go (CPU twin: `thinKeeps`)
fn thin_keeps(b: u32, q: vec2<f32>, sc: f32) -> bool {
  let h = to_view(vec3<f32>(0.0));
  let kh = CAM_DISTANCE / (CAM_DISTANCE - h.z);
  let hq = sky_screen(h, kh);
  let c1 = sky_screen(to_view(vec3<f32>(1.0, 0.0, 0.0)), kh) - hq;
  let c2 = sky_screen(to_view(vec3<f32>(0.0, 1.0, 0.0)), kh) - hq;
  let e = 0.15 * 0.15 * (sc * kh) * (sc * kh);
  let A = c1.x * c1.x + c2.x * c2.x + e;
  let B = c1.x * c1.y + c2.x * c2.y;
  let C = c1.y * c1.y + c2.y * c2.y + e;
  let dd = q - hq;
  let det = A * C - B * B;
  let r2 = (C * dd.x * dd.x - 2.0 * B * dd.x * dd.y + A * dd.y * dd.y) / det;
  let R = sqrt(r2);
  let sig = exp(-R) + (su.thin - 1.0) * exp(-R / 0.3);
  let p = 0.15 + 0.85 * exp(-3.0 * sig);
  return f32((b * 2654435761u) >> 8u) / 16777216.0 < p;
}

struct Cull {
  ok: bool,
  q: vec2<f32>,
  k: f32,
  app_r: f32,
  np: u32,
}

fn cull(b: u32) -> Cull {
  let g0 = bg[b * 3u];
  let v = to_view(g0.xyz);
  let depth = CAM_DISTANCE - v.z;
  var none = Cull(false, vec2<f32>(0.0), 0.0, 0.0, 0u);
  if (depth < 2.0) {
    return none;
  }
  let k = CAM_DISTANCE / depth;
  if (k > 0.8) {
    return none;
  }
  let sc = view.scale;
  let zf = sc / 84.0;
  let q = sky_screen(v, k);
  let m = 120.0 * zf;
  if (!(q.x > -m && q.x < PLATE_W + m && q.y > -m && q.y < PLATE_W + m)) {
    return none;
  }
  let app_r = (g0.w * k) * sc;
  if (app_r > 140.0) {
    return none;
  }
  if (su.thin > 0.0 && !thin_keeps(b, q, sc)) {
    return none;
  }
  let np = u32(clamp(floor(app_r * 2.2 + 0.5), 10.0, 150.0));
  return Cull(true, q, k, app_r, np);
}

@compute @workgroup_size(64)
fn sky_cull(@builtin(global_invocation_id) id: vec3<u32>) {
  let b = id.x;
  if (b >= su.n_bg) {
    return;
  }
  let c = cull(b);
  vis_in[b] = Instance(c.q, b, c.k, vec4<f32>(c.app_r, f32(c.np), 0.0, 0.0));
  keys[b] = select(CLS_DROP, CLS_KEEP, c.ok);
}

// the basis of the plane with normal n (app23.js:L861)
fn plane_basis(n: vec3<f32>, e1: ptr<function, vec3<f32>>, e2: ptr<function, vec3<f32>>) {
  var a = vec3<f32>(1.0, 0.0, 0.0);
  if (abs(n.z) < 0.9) {
    a = vec3<f32>(0.0, 0.0, 1.0);
  }
  let c = vec3<f32>(n.y * a.z - n.z * a.y, n.z * a.x - n.x * a.z, n.x * a.y - n.y * a.x);
  let l = sqrt(c.x * c.x + c.y * c.y + c.z * c.z);
  let u = vec3<f32>(c.x / l, c.y / l, c.z / l);
  *e1 = u;
  *e2 = vec3<f32>(n.y * u.z - n.z * u.y, n.z * u.x - n.x * u.z, n.x * u.y - n.y * u.x);
}

@compute @workgroup_size(64)
fn sky_dots(@builtin(global_invocation_id) id: vec3<u32>) {
  let s = id.x;
  // with the lens on, the second block of slots holds the counter-images (ADR 0103) and the next
  // LENS_EXTRA blocks the magnified copies of the primary images (ADR 0107)
  let nd = su.vis_cap * DOTS_PER_GALAXY;
  var n_img = 1u;
  if (lensz.on != 0u) {
    n_img = 2u + LENS_EXTRA;
  }
  // `lensAuto` (lensz.on == 2) adds the two side images (ADR 0120)
  if (lensz.on == 2u) {
    n_img = n_img + LENS_SIDE;
  }
  if (s >= nd * n_img) {
    return;
  }
  dots_out[s] = Instance(vec2<f32>(0.0), 0u, 0.0, vec4<f32>(0.0));
  let img = s / nd;
  let sg = s % nd;
  let g = sg / DOTS_PER_GALAXY;
  let j = sg % DOTS_PER_GALAXY;
  if (g >= min(vargs[1], su.vis_cap)) {
    return;
  }
  let V = vis[g];
  if (j >= u32(V.m.y)) {
    return;
  }
  let b = V.layer;
  let g0 = bg[b * 3u];
  let g1 = bg[b * 3u + 1u];
  let g2 = bg[b * 3u + 2u];
  // `skyLit`: the tint in bits 0 to 3, the disc's last radius in bits 4 to 11 (ADR 0132)
  let gw = bitcast<u32>(g2.w);
  let lit = su.lit != 0u && gw != 0u;
  let idx = b * DOT_STRIDE + j;
  var lx = 0.0;
  var ly = 0.0;
  var lz = 0.0;
  if (rand_f32(su.key, STREAM_SKY_DOTS, idx, 0u) < g2.z) {
    // the bulge: a Hernquist-like radius, a point of the sphere, flattened to 0.8 in z
    let sq = sqrt(min(rand_f32(su.key, STREAM_SKY_DOTS, idx, 1u), 0.97));
    let br = (0.18 * sq) / (1.0 - sq);
    let z = 2.0 * rand_f32(su.key, STREAM_SKY_DOTS, idx, 2u) - 1.0;
    let t = rand_f32(su.key, STREAM_SKY_DOTS, idx, 3u) * 6.28318;
    let q = sqrt(1.0 - z * z);
    lx = (q * cos_f(t)) * br;
    ly = (q * sin_f(t)) * br;
    lz = (z * br) * 0.8;
  } else {
    // the disc: an exponential radius; a half of the points on two logarithmic arms
    var R2 = -0.35 * log(rand_f32(su.key, STREAM_SKY_DOTS, idx, 1u) * rand_f32(su.key, STREAM_SKY_DOTS, idx, 2u) + 1e-9);
    var th = rand_f32(su.key, STREAM_SKY_DOTS, idx, 3u) * 6.28;
    if (rand_f32(su.key, STREAM_SKY_DOTS, idx, 4u) < 0.55) {
      th = ((log(R2 / 0.08 + 1.0) / 0.45) + 3.14159265358979 * floor(rand_f32(su.key, STREAM_SKY_DOTS, idx, 5u) * 2.0)) +
        rand_gauss_f(su.key, STREAM_SKY_DOTS, idx, 6u) * 0.35;
    }
    // `skyLit`: surface-brightness dimming takes a far disc's outskirts
    if (lit && R2 > (f32((gw >> 4u) & 255u) / 255.0) * LIT_DISC_MAX) {
      return;
    }
    R2 = min(R2, 1.6);
    lx = R2 * cos_f(th);
    ly = R2 * sin_f(th);
    lz = rand_gauss_f(su.key, STREAM_SKY_DOTS, idx, 8u) * 0.05;
  }
  var e1 = vec3<f32>(0.0);
  var e2 = vec3<f32>(0.0);
  let n = g1.xyz;
  plane_basis(n, &e1, &e2);
  let rad = g0.w;
  let w = vec3<f32>(
    g0.x + rad * ((lx * e1.x + ly * e2.x) + lz * n.x),
    g0.y + rad * ((lx * e1.y + ly * e2.y) + lz * n.y),
    g0.z + rad * ((lx * e1.z + ly * e2.z) + lz * n.z),
  );
  let pv = to_view(w);
  let pk = CAM_DISTANCE / (CAM_DISTANCE - pv.z);
  let pq = sky_screen(pv, pk);
  let zf = view.scale / 84.0;
  let t = pool[KNOT_POOL + u32(floor(rand_f32(su.key, STREAM_SKY_DOTS, idx, 10u) * f32(su.n_dot_pool)))];
  let k = 0.62 * max(0.6, min(1.3, zf));
  let size = dot_base[t] * k;
  let rot = rand_f32(su.key, STREAM_SKY_DOTS, idx, 11u) * 6.28;
  var pl = pq;
  if (lensz.on != 0u) {
    let kz = lens_depth_k(pv.z);
    if (img == 0u) {
      pl = lens_pos(pq, kz);
    } else if (img == 1u) {
      // the second image, when the source has one
      let c = lens_counter(pq, kz);
      if (c.z < 0.5) {
        return;
      }
      pl = lens_place(c.xy);
    } else if (lensz.on == 2u && img >= 2u + LENS_EXTRA) {
      // a side image, kept with probability min(1, |mu|) at its own place (ADR 0120)
      var sd = vec3<f32>(0.0);
      let which = img - 2u - LENS_EXTRA;
      if (which >= 2u) {
        sd = lens_central(pq, kz);
      } else {
        sd = lens_side(pq, kz, which);
      }
      if (sd.z < 0.5) {
        return;
      }
      let si = lens_image_at(sd.xy, kz);
      var smu = abs(si.m.x * si.m.w - si.m.z * si.m.y);
      if (which >= 2u && su.lit == 0u) {
        smu = max(smu, LENS_CENTRAL_MIN);
      }
      if (!(rand_f32(su.key, STREAM_SKY_DOTS, idx, 12u) < smu)) {
        return;
      }
      pl = si.pos;
    } else {
      // a copy of the primary image, present as often as the image is magnified: n images in all,
      // n = floor(|mu| + u), each the image of the source point moved within the dot's own spacing
      let im = lens_image(pq, kz);
      let mu = abs(im.m.x * im.m.w - im.m.z * im.m.y);
      if (floor(mu + rand_f32(su.key, STREAM_SKY_DOTS, idx, 12u)) < f32(img)) {
        return;
      }
      let rho = 0.6 * V.m.x / sqrt(V.m.y);
      let jit = vec2<f32>(
        rho * (2.0 * rand_f32(su.key, STREAM_SKY_DOTS, idx, 13u) - 1.0),
        rho * (2.0 * rand_f32(su.key, STREAM_SKY_DOTS, idx, 14u) - 1.0),
      );
      pl = lens_pos(pq + jit, kz);
    }
  }
  let p = sm_warp(pl, su.wobble);
  let c = cos_f(rot);
  let sn = sin_f(rot);
  var alpha = 1.0;
  if (lit) {
    alpha = 1.0 + 2.0 * f32(gw & 15u);
  }
  dots_out[s] = Instance(p, t, alpha, vec4<f32>(c * size, sn * size, -(sn * size), c * size));
}

fn mul2(A: vec4<f32>, B: vec4<f32>) -> vec4<f32> {
  return vec4<f32>(
    A.x * B.x + A.z * B.y,
    A.y * B.x + A.w * B.y,
    A.x * B.z + A.z * B.w,
    A.y * B.z + A.w * B.w,
  );
}

fn rm2(c: f32, s: f32) -> vec4<f32> {
  return vec4<f32>(c, s, -s, c);
}

// orient (app23.js:L863), the plane's tilt angle as a cosine and a sine (no atan2)
fn orient(n: vec3<f32>, size: f32, spin: f32, flat_min: f32) -> vec4<f32> {
  let nv = to_view(n);
  let cos_i = abs(nv.z);
  let rho = sqrt(nv.x * nv.x + nv.y * nv.y);
  var c0 = 1.0;
  var s0 = 0.0;
  if (rho > 0.0) {
    c0 = nv.x / rho;
    s0 = nv.y / rho;
  }
  let cphi = -(s0 * view.cos_pa + c0 * view.sin_pa);
  let sphi = c0 * view.cos_pa - s0 * view.sin_pa;
  let fl = size * max(flat_min, cos_i);
  var M = mul2(rm2(cphi, sphi), vec4<f32>(size, 0.0, 0.0, fl));
  var mir = 1.0;
  if (nv.z < 0.0) {
    mir = -1.0;
  }
  M = mul2(M, vec4<f32>(mir, 0.0, 0.0, 1.0));
  return mul2(M, rm2(cos_f(spin), sin_f(spin)));
}

@compute @workgroup_size(64)
fn rows_sky(@builtin(global_invocation_id) id: vec3<u32>) {
  let r = id.x;
  // with the lens on a second half of rows holds the counter-images' drawings (ADR 0103)
  let nr = su.vis_cap * 3u;
  var n_img = 1u;
  if (lensz.on != 0u) {
    n_img = 2u;
  }
  // `lensAuto` adds the two side images' blocks (ADR 0126)
  if (lensz.on == 2u) {
    n_img = 4u;
  }
  if (r >= nr * n_img) {
    return;
  }
  let counter = r >= nr;
  let root = r / nr;
  var I = VInst(
    vec4<f32>(0.0),
    vec2<f32>(0.0),
    0.0,
    0.0,
    vec4<f32>(0.0),
    vec4<f32>(0.0),
    INACTIVE,
    0u,
    r * su.stride_c,
    r * su.stride_d,
    r * su.stride_b,
    0u,
    0u,
    0u,
  );
  let rr = r % nr;
  let g = rr / 3u;
  let a = rr % 3u;
  if (g < min(vargs[1], su.vis_cap)) {
    let V = vis[g];
    let b = V.layer;
    let g1 = bg[b * 3u + 1u];
    let g2 = bg[b * 3u + 2u];
    let item = items[bitcast<u32>(g2.x)];
    let arms = (item & ARMS_FLAG) != 0u;
    var flat_min = 0.12;
    if ((item & SMOOTH_FLAG) != 0u) {
      flat_min = 0.5;
    }
    var rows = 1u;
    if (arms) {
      rows = u32(g2.y);
    }
    // `skyLit` (ADR 0132): a galaxy this small is its tinted dots only
    if (su.lit != 0u && bitcast<u32>(g2.w) != 0u && V.m.x < LIT_DRAWN_MIN) {
      rows = 0u;
    }
    if (a < rows) {
      let n = g1.xyz;
      var M0 = orient(n, V.m.x * 2.1, g1.w, flat_min);
      // v21's weak shear stands in for a lens the engine does not solve: with the real lens on the
      // drawing is lensed vertex by vertex already (ADR 0101), so it is not sheared as well
      if (su.massive != 0u && lensz.on == 0u) {
        let sc = view.scale;
        let dx = V.pos.x - PLATE_HALF;
        let dy = V.pos.y - PLATE_HALF;
        let h = sqrt(dx * dx + dy * dy);
        var rf = h;
        if (h == 0.0) {
          rf = 1.0;
        }
        let gam = min(0.45, (0.35 * (1.3 * sc)) / rf);
        var cph = 0.0;
        var sph = 1.0;
        if (h != 0.0) {
          cph = -(dy / rf);
          sph = dx / rf;
        }
        var S = mul2(rm2(cph, sph), vec4<f32>(1.0 + gam, 0.0, 0.0, 1.0 - gam));
        S = mul2(S, rm2(cph, -sph));
        M0 = mul2(S, M0);
      }
      // with the lens on, the drawing keeps its source-plane matrix and place and every vertex is put
      // at its own primary image (WARP_LENS, ADR 0101)
      let at = V.pos;
      if (lensz.on != 0u) {
        I.warp = WARP_LENS;
        if (counter) {
          I.warp = WARP_LENS_COUNTER;
        }
        // the depth of the galaxy's own centre sets how much of the lens it feels
        I.w = vec4<f32>(lens_depth_k(to_view(bg[b * 3u].xyz).z), f32(max(root, 1u) - 1u), 0.0, 0.0);
      }
      var M = M0;
      if (arms) {
        let ang = (6.28318530717959 * f32(a)) / g2.y;
        M = mul2(M0, rm2(cos_f(ang), sin_f(ang)));
      }
      I.m = M;
      I.t = at;
      I.ps = 0.42;
      I.sc = sqrt(abs(M.x * M.w - M.y * M.z));
      I.drawing = item & ~(ARMS_FLAG | SMOOTH_FLAG);
    }
  }
  inst[r] = I;
}

// one dot of a lit star: the dots tile at p, `ax` along the angle, `w` across (spikeDot)
fn spike_dot(slot: u32, p: vec2<f32>, ang: f32, ax: f32, w: f32, alpha: f32) {
  let c = cos_f(ang);
  let s = sin_f(ang);
  spike_out[slot] = Instance(p, LIT_SPIKE_TILE, alpha, vec4<f32>(c * ax, s * ax, -(s * w), c * w));
}

// `skyLit`: a foreground star as its core and its diffraction spikes (fgSpikes): HST four, JWST
// (su.lit == 2) six at 60 degrees from the vertical pair and two short ones across
fn fg_spikes(i: u32, p: vec2<f32>, size: f32, alpha: f32, rot: f32) {
  let base = i * LIT_SPIKE_SLOTS;
  let cr = min(6.0, 1.5 + 0.06 * size) / LIT_DOT_FILL;
  spike_dot(base, p, rot, cr, cr, alpha);
  let w = LIT_SPIKE_W / LIT_DOT_FILL;
  let jwst = su.lit == 2u;
  var n = 4u;
  if (jwst) {
    n = 8u;
  }
  for (var j = 0u; j < n; j++) {
    let is_short = jwst && j >= 6u;
    var turn = 1.5707963267948966 * f32(j);
    if (jwst) {
      turn = 1.5707963267948966 + 1.0471975511965976 * f32(j);
      if (is_short) {
        turn = 3.141592653589793 * f32(j - 6u);
      }
    }
    let ang = rot + turn;
    var len = size * LIT_SPIKE_LEN;
    if (is_short) {
      len = len * LIT_SPIKE_SHORT;
    }
    let hl = len * 0.5;
    let c = p + vec2<f32>(cos_f(ang) * hl, sin_f(ang) * hl);
    spike_dot(base + 1u + j, c, ang, len / LIT_DOT_FILL, w, alpha);
  }
}

@compute @workgroup_size(64)
fn sky_fg(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= su.n_fg) {
    return;
  }
  fg_out[i] = Instance(vec2<f32>(0.0), 0u, 0.0, vec4<f32>(0.0));
  if (su.lit != 0u) {
    for (var j = 0u; j < LIT_SPIKE_SLOTS; j++) {
      spike_out[i * LIT_SPIKE_SLOTS + j] = Instance(vec2<f32>(0.0), 0u, 0.0, vec4<f32>(0.0));
    }
  }
  let f0 = fg[i * 2u];
  let f1 = fg[i * 2u + 1u];
  let v = to_view(f0.xyz);
  let depth = CAM_DISTANCE - v.z;
  if (depth < 3.0) {
    return;
  }
  let k = CAM_DISTANCE / depth;
  let q = sky_screen(v, k);
  if (!(q.x > -40.0 && q.x < PLATE_W + 40.0 && q.y > -40.0 && q.y < PLATE_W + 40.0)) {
    return;
  }
  var size = f0.w * min(2.2, k / 0.42);
  var alpha = 1.0;
  if (view.persp != 0.0) {
    // out of focus (ADR 0090): a star near the camera is larger and fainter, so the foreground
    // reads as a different depth from the galaxy
    let near = k / 0.42;
    size = f0.w * min(3.0, near);
    let t = clamp((near - 1.1) / 1.3, 0.0, 1.0);
    alpha = 1.0 - 0.45 * ((t * t) * (3.0 - 2.0 * t));
  }
  let rot = f1.x;
  // a foreground star is a star of our own galaxy, in front of any lens (ADR 0107)
  let p = sm_warp(q, su.wobble);
  let c = cos_f(rot);
  let s = sin_f(rot);
  // `skyLit` (ADR 0132): the star is its core and spikes, not the drawn star
  if (su.lit != 0u) {
    fg_spikes(i, p, size, alpha + 2.0 * f1.z, rot);
    return;
  }
  // the star's temperature tint rides in its alpha: alpha + 2 * tint (ADR 0091)
  fg_out[i] = Instance(p, bitcast<u32>(f1.y), alpha + 2.0 * f1.z, vec4<f32>(c * size, s * size, -(s * size), c * size));
}

// One world-space dust detail field: dust_field(world, footprint), unit mean.
// CPU twin and bake: physics/dust/field.ts (keep both in step).
//
// Host contract: declare `u_dust_field: DustFieldParams` and provide
//   fn dust_tile(uvw: vec3f, lod: f32) -> vec4f
// returning textureSampleLevel of the baked 64^3 rgba16float tile
// (repeat addressing, linear min/mag/mip filtering, 7 mips), and
//   fn dust_shear(r: f32) -> vec2f
// the differential-rotation backtrace (angle, strain) at galactocentric
// radius r: the raster's eddy_shear(r), or dust_log_spiral_shear(r) below.
//
// Footprint: pass the pixel footprint at the sample. The march must resolve
// along the ray what the footprint resolves across it: steps of about the
// footprint, or jittered steps accumulated over frames. A fixed step much
// longer than the footprint point-samples fine octaves along the ray (lab:
// column tails -3.9 instead of -5.5, E(k) slope -1.8 instead of -2.35, and
// isolated knots); clamping the footprint to a long step instead blurs the
// image (slope -5.5). Measured in /tmp/dust-noise/lab stepcheck.py.
//
// Cost per call: one tile fetch per resolved octave, at most 5 (a trilinear
// mip-interpolated fetch is 16 texels in hardware). Octaves whose period the
// footprint no longer resolves are skipped, so distant samples cost 1-2.
// No other texture reads, no loops over neighbours, no branches per mode.

struct DustFieldParams {
  scale: vec4f,   // x top period (scene units), y period ratio, z shear multiplier (turnovers; B stretch), w vertical compression
  shape: vec4f,   // x contrast multiplier, y core radius of the log-spiral default shear (scene units), z regime strength, w unused
  phase: vec4f,   // xyz tile phase (seed), w unused
}

const DUST_TILE_N: f32 = 64.0;
const DUST_MAX_LOD: f32 = 6.0;  // log2(DUST_TILE_N): one texel left = the tile mean (exactly 1)

// Exact rotation by an irrational angle, R = 1/3 (1 2 2; 2 1 -2; -2 2 -1),
// raised to the power k + 1 for octave k (rows as in field.ts).
const DUST_ROT = array<mat3x3f, 5>(
  mat3x3f(1. / 3., 2. / 3., -2. / 3., 2. / 3., 1. / 3., 2. / 3., 2. / 3., -2. / 3., -1. / 3.),
  mat3x3f(1. / 9., 8. / 9., 4. / 9., 8. / 9., 1. / 9., -4. / 9., -4. / 9., 4. / 9., -7. / 9.),
  mat3x3f(25. / 27., 2. / 27., 10. / 27., 2. / 27., 25. / 27., -10. / 27., -10. / 27., 10. / 27., 23. / 27.),
  mat3x3f(49. / 81., 32. / 81., -56. / 81., 32. / 81., 49. / 81., 56. / 81., 56. / 81., -56. / 81., 17. / 81.),
  mat3x3f(1. / 243., 242. / 243., 22. / 243., 242. / 243., 1. / 243., -22. / 243., -22. / 243., 22. / 243., -241. / 243.),
);

// Per octave: channel weights at regime 0 and 1, and the contrast w.
const DUST_LO = array<vec3f, 5>(vec3f(1., 0., 0.), vec3f(1., 0., 0.), vec3f(0., 1., 0.), vec3f(0., 0., 1.), vec3f(0., 0., 1.));
const DUST_HI = array<vec3f, 5>(vec3f(1., 0., 0.), vec3f(0., 1., 0.), vec3f(0., .5, .5), vec3f(0., .5, .5), vec3f(0., 0., 1.));
const DUST_W = array<f32, 5>(1.0, 0.9, 0.75, 0.67, 0.45);

fn dust_octave_offset(k: f32) -> vec3f {
  return fract(vec3f(0.6180339, 0.7548777, 0.5698403) * (k + 1.0));
}

// Default shear for hosts without a rotation-curve table: theta = ln R has
// R dtheta/dR = 1 at every radius, so with multiplier gamma structure
// stretches along a trailing logarithmic spiral by
// (|gamma| + sqrt(4 + gamma^2)) / 2 with no seam; it fades inside the core.
fn dust_log_spiral_shear(r: f32) -> vec2f {
  let core2 = max(u_dust_field.shape.y * u_dust_field.shape.y, 1e-12);
  let r2 = r * r;
  return vec2f(0.5 * log((r2 + core2) / core2), r2 / (r2 + core2));
}

// Sheared flow frame: rotate by the backtraced angle (times the multiplier,
// e.g. more turnovers where the field is ordered). Returns the frame point
// (xyz) and the largest stretch of the map (w), which sets the filter.
fn dust_frame(world: vec3f) -> vec4f {
  let sh = dust_shear(length(world.xy)) * u_dust_field.scale.z;
  let c = cos(sh.x);
  let s = sin(sh.x);
  let stretch = max(0.5 * (abs(sh.y) + sqrt(4.0 + sh.y * sh.y)), u_dust_field.scale.w);
  return vec4f(c * world.x - s * world.y, s * world.x + c * world.y, world.z * u_dust_field.scale.w, stretch);
}

// world in scene units (galaxy frame, z up); footprint = pixel size at the
// sample in scene units. Returns a unit-mean density multiplier >= 0.
fn dust_field(world: vec3f, footprint: f32) -> f32 {
  let frame = dust_frame(world);
  let q = frame.xyz;
  let fp = max(footprint, 1e-12) * frame.w * DUST_TILE_N;
  var density = 1.0;
  var regime = 0.5;
  var period = u_dust_field.scale.x;
  for (var k = 0u; k < 5u; k++) {
    let lod = log2(fp / period);
    if (lod >= DUST_MAX_LOD) { break; }
    let uvw = (DUST_ROT[k] * q) / period + dust_octave_offset(f32(k)) + u_dust_field.phase.xyz;
    let t = dust_tile(uvw, max(lod, 0.0));
    if (k == 0u) { regime = clamp(0.5 + u_dust_field.shape.z * (t.w - 0.5), 0.0, 1.0); }
    let d = dot(t.xyz, mix(DUST_LO[k], DUST_HI[k], regime));
    density *= 1.0 + min(DUST_W[k] * u_dust_field.shape.x, 1.0) * (d - 1.0);
    period /= u_dust_field.scale.y;
  }
  return density;
}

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
// One filtered read per resolved band. Stop as soon as even the longest
// wavelength in a band would fall below two samples per cycle.

struct DustFieldParams {
  scale: vec4f,   // x top period (scene units), y period ratio, z shear multiplier (turnovers; B stretch), w vertical compression
  shape: vec4f,   // x contrast multiplier, y core radius of the log-spiral default shear (scene units), z regime strength, w unused
  phase: vec4f,   // xyz tile phase (seed), w unused
}

const DUST_TILE_SPAN: f32 = 4.0;
const DUST_TILE_N: f32 = 64.0;

// Generated from field.ts OCTAVE_ROTATIONS (rows transposed to WGSL
// columns) and DUST_OCTAVES (vertical compression, ratio scale, sigma).
const DUST_ROT = array<mat3x3f, 12>(
  mat3x3f(0.300353421, -0.818969559, 0.488954684, 0.575161898, -0.253432305, -0.777792298, 0.760905128, 0.514840682, 0.394920826),
  mat3x3f(-0.343195804, 0.348357610, -0.872274966, -0.939254815, -0.123203993, 0.320345389, 0.004126995, 0.929229655, 0.369479656),
  mat3x3f(-0.494484607, -0.866042079, 0.073865355, 0.812200795, -0.430129326, 0.394104849, -0.309539727, 0.254872281, 0.916092396),
  mat3x3f(0.871747253, 0.112095830, -0.476960430, 0.062826960, -0.991014603, -0.118079762, -0.485911000, 0.072969734, -0.870956898),
  mat3x3f(0.844936240, 0.466329815, 0.261952771, -0.031744824, -0.445167884, 0.894884250, 0.533924168, -0.764435778, -0.361334920),
  mat3x3f(0.895559869, -0.394474297, 0.205821649, -0.444891477, -0.786990272, 0.427455126, -0.006640425, -0.474379954, -0.880295157),
  mat3x3f(-0.462462879, -0.750462919, 0.472158333, -0.443916694, -0.264992767, -0.855988786, 0.767506387, -0.605462005, -0.210593700),
  mat3x3f(0.178717437, -0.159299200, -0.970919071, -0.298337916, -0.949121850, 0.100807747, -0.937579099, 0.271645870, -0.217149615),
  mat3x3f(0.226611448, -0.931320436, -0.285113131, 0.185879829, 0.328701258, -0.925961215, 0.956083647, 0.156836632, 0.247601151),
  mat3x3f(0.459708229, 0.388244142, 0.798708226, 0.459884270, -0.873465362, 0.159889710, 0.759720213, 0.293810734, -0.580086589),
  mat3x3f(-0.511436251, 0.303083421, -0.804097880, 0.577948669, -0.571161160, -0.582881004, -0.635931047, -0.762833775, 0.116945863),
  mat3x3f(-0.428656292, -0.892046883, -0.143199655, 0.247145500, -0.268231956, 0.931112624, -0.869006838, 0.363736134, 0.335444689),
);
const DUST_BAND = array<vec3f, 12>(
  vec3f(1.000000000, 1.010601411, 0.358396980),
  vec3f(1.500000000, 0.989679153, 0.383484769),
  vec3f(2.000000000, 1.034682519, 0.410328702),
  vec3f(2.250000000, 1.024206195, 0.439051712),
  vec3f(2.500000000, 0.972764722, 0.469785331),
  vec3f(2.750000000, 0.983971020, 0.502670305),
  vec3f(3.000000000, 1.006720498, 0.537857226),
  vec3f(3.200000000, 1.028878273, 0.575507232),
  vec3f(3.400000000, 0.997967827, 0.615792738),
  vec3f(3.600000000, 1.022897604, 0.658898230),
  vec3f(3.800000000, 0.967619765, 0.705021106),
  vec3f(4.000000000, 1.018913037, 0.754372583),
);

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

// Lattice gradient noise with an integer hash (no texture, no tiling).
// CPU twin: gamerNoise in physics/dust/field.ts.
fn gamer_hash(i: vec3i) -> u32 {
  var v = vec3u(i) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v.x ^ v.y ^ v.z;
}
const GAMER_G = array<vec3f, 12>(
  vec3f(1, 1, 0), vec3f(-1, 1, 0), vec3f(1, -1, 0), vec3f(-1, -1, 0),
  vec3f(1, 0, 1), vec3f(-1, 0, 1), vec3f(1, 0, -1), vec3f(-1, 0, -1),
  vec3f(0, 1, 1), vec3f(0, -1, 1), vec3f(0, 1, -1), vec3f(0, -1, -1),
);
fn gamer_grad(h: u32, d: vec3f) -> f32 { return dot(GAMER_G[h % 12u], d); }
fn gamer_noise(p: vec3f) -> f32 {
  let i = vec3i(floor(p));
  let f = p - floor(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var n = 0.0;
  for (var c = 0u; c < 8u; c++) {
    let o = vec3i(i32(c & 1u), i32((c >> 1u) & 1u), i32((c >> 2u) & 1u));
    let w = mix(1.0 - u, u, vec3f(o));
    n += w.x * w.y * w.z * gamer_grad(gamer_hash(i + o), f - vec3f(o));
  }
  return n;
}

// GAMER dust (Groeneboom & Dahle 2014 ApJ 783 138, eq. 3):
//   Phi = Theta( sum_k f_k^-nu P(f_k x) )^alpha,  Theta = 1/x, nu = 1, alpha = 4 for dust.
// The octaves are SUMMED first and the sum inverted, so its zero
// crossings become a connected network of sharp filaments; a product of
// independent per-octave multipliers (the previous field) makes haze.
// Octaves are geometric (ratio scale.y) rather than linear so the field
// spans kpc to sub-pc, each on its own random rotation and offset (no
// axis-aligned textile pattern, no shared lattice origin). The sum is
// standardised by its running rms so the filament transform has the same
// one-point statistics at every footprint; shape.w holds the measured
// mean of (floor + |z|)^-alpha, phase.w the floor.
// world in scene units (galaxy frame, z up); footprint = pixel size at the
// sample in scene units. Returns a unit-mean density multiplier >= 0.
fn dust_field(world: vec3f, footprint: f32) -> f32 {
  let frame = dust_frame(world);
  let scale = u_dust_field.scale;
  let fp = max(footprint, 1e-12) / scale.x;
  if (fp * frame.w >= 0.5 || u_dust_field.shape.x == 0.0) { return 1.0; }
  // Never taken (strength >= 0): keeps the host's tile binding in auto layouts.
  if (u_dust_field.shape.x < 0.0) { return dust_tile(vec3f(0.0), 0.0).x; }
  let q = frame.xyz / scale.x;
  var sum = 0.0;
  var power = 0.0;
  var frequency = 1.0;
  var first = 1.0;
  for (var k = 0u; k < 12u; k++) {
    let band = DUST_BAND[k];
    let width = fp * max(frame.w, scale.w * band.x) * frequency;
    // Keep two octaves of margin: the inversion sharpens each octave's
    // zero crossings well below its period.
    let fade = 1.0 - smoothstep(0.125, 0.25, width);
    if (fade <= 0.0) { break; }
    if (k == 0u) { first = fade; }
    let pos = vec3f(q.xy, q.z * band.x) * frequency;
    let a = fade / frequency;
    sum += a * gamer_noise(DUST_ROT[k] * pos + 17.0 * dust_octave_offset(f32(k)) + 31.0 * u_dust_field.phase.xyz);
    power += a * a;
    frequency *= scale.y * band.y;
  }
  if (power <= 0.0) { return 1.0; }
  // 0.2 ~ rms of one gradient-noise octave (measured in the CPU twin).
  let z = abs(sum) * inverseSqrt(power) / 0.2;
  let alpha = 4.0 * u_dust_field.shape.x;
  let g = pow(u_dust_field.phase.w + z, -alpha) / max(u_dust_field.shape.w, 1e-6);
  return mix(1.0, min(g, 64.0), first);
}

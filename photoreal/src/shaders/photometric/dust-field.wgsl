// One world-space dust detail field: dust_field(world, footprint), unit mean.
// CPU twin and bake: physics/dust/field.ts (keep both in step).
//
// Structure is GAMER (Groeneboom & Dahle 2014 eq. 3); see
// physics/dust/gamer.ts for the model, footprint filtering and LUT.
//
// Host contract: declare `u_dust_field: DustFieldParams` and provide
//   fn dust_tile(uvw: vec3f, lod: f32) -> vec4f
// returning textureSampleLevel (lod 0, linear filtering) of the GAMER
// filter LUT (gamer.ts gamerLut: 64 x 64 x 16 rgba16float), and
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
  shape: vec4f,   // x structure on (0 = flat field), y core radius of the log-spiral default shear (scene units), z radius where the largest eddies reach the top period (scene units, 0 everywhere), w their size at the centre over that
  phase: vec4f,   // xyz noise phase (seed), w unused
  amp: array<vec4f, 4>, // GAMER octave amplitudes a_k / sigma_total (16)
  gamer: vec4f,   // x alpha, y unresolved-rms factor (octave rms / sigma_total), z band decay (host only), w unused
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

// ---------------------------------------------------------------- GAMER
// Twin of physics/dust/gamer.ts: keep in step.

// GENERATED by tools/gamer-wgsl-consts.ts from gamer.ts GAMER_ROTATIONS (rows transposed to WGSL columns) and GAMER_LACUNARITY.
const GAMER_ROT = array<mat3x3f, 16>(
  mat3x3f(-0.473264061, -0.593883593, 0.650633081, 0.819166414, -0.568353948, 0.077072532, 0.324017768, 0.569452428, 0.755470991),
  mat3x3f(0.022056906, -0.419102993, 0.907670741, -0.487977197, 0.787885593, 0.375652164, -0.872577646, -0.451208348, -0.187134385),
  mat3x3f(-0.779260988, -0.108879124, 0.617169060, 0.297452481, 0.802540428, 0.517156536, -0.551610673, 0.586578382, -0.593002081),
  mat3x3f(-0.307230408, 0.596488417, -0.741492445, -0.875453971, -0.482627768, -0.025510432, -0.373081521, 0.641304924, 0.670476079),
  mat3x3f(0.411442194, -0.731828707, -0.543269790, 0.369166680, -0.411166757, 0.833461373, -0.833325437, -0.543478281, 0.100995421),
  mat3x3f(0.025535030, 0.972743117, -0.230475139, -0.522413285, 0.209549134, 0.826543115, 0.852309992, 0.099297471, 0.513524771),
  mat3x3f(0.776746801, 0.463689631, -0.426211607, 0.411153761, 0.139304724, 0.900858912, 0.477092226, -0.874977783, -0.082443237),
  mat3x3f(0.083872324, -0.993188475, -0.080883170, -0.981604124, -0.068376628, -0.178263795, 0.171519029, 0.094346652, -0.980652809),
  mat3x3f(-0.409335596, 0.658521157, -0.631501588, 0.081703951, -0.662907009, -0.744230315, -0.908718237, -0.356236134, 0.217547655),
  mat3x3f(0.962796727, -0.220976730, 0.155536966, 0.084076046, 0.791972767, 0.604739907, -0.256814489, -0.569164670, 0.781087637),
  mat3x3f(0.703497007, 0.268356121, -0.658085826, 0.210131203, 0.806030654, 0.553316783, 0.678923294, -0.527541066, 0.510650158),
  mat3x3f(-0.878406456, 0.295964566, 0.375242685, -0.477113515, -0.588505584, -0.652705042, 0.027654851, -0.752373679, 0.658155799),
  mat3x3f(0.011626837, 0.724139579, 0.689555427, 0.766973902, -0.448918296, 0.458501250, 0.641572950, 0.523540097, -0.560615659),
  mat3x3f(0.487021719, -0.839496512, -0.240946989, -0.753694712, -0.264572045, -0.601619410, 0.441309558, 0.474602190, -0.761576414),
  mat3x3f(-0.778879093, 0.524018100, 0.344604684, -0.092244165, 0.447765918, -0.889379951, -0.620353425, -0.724507221, -0.300417900),
  mat3x3f(-0.725021922, 0.661224919, 0.192678020, 0.616489190, 0.498338049, 0.609590245, 0.307057472, 0.560750208, -0.768944025),
);
const GAMER_LAC = array<f32, 16>(1.026422876, 0.975344016, 1.029972231, 0.971604736, 1.020229898, 1.009608518, 0.995778871, 0.972968732, 1.032569132, 0.973499101, 0.978477624, 0.997207780, 1.031029978, 0.977860153, 1.029337512, 1.002961750);
// END GENERATED

// The twelve edge gradients (h % 12) come in xy, xz and yz quartets with
// the two low bits selecting the signs of the two nonzero components.
// h % 12 = 4 * ((h >> 2) % 3) + (h & 3). For y = h >> 2 < 2^30 the product
// y * 0x55555556 mod 2^32 is (y % 3) * 0x55555556 + 2 * (y / 3), which lies
// in [0, 0x2AAAAAAA), [0x55555556, 0x80000000) or [0xAAAAAAAC, 0xD5555556)
// for remainders 0, 1, 2: the same quartet as h % 12, without a modulo.
fn gamer_project4(h: vec4u, dx: vec4f, dy: vec4f, dz: vec4f) -> vec4f {
  let r = (h >> vec4u(2u)) * 0x55555556u;
  let a = select(dx, dy, r >= vec4u(0x80000000u));
  let b = select(dz, dy, r < vec4u(0x40000000u));
  return select(a, -a, (h & vec4u(1u)) != vec4u(0u)) + select(b, -b, (h & vec4u(2u)) != vec4u(0u));
}

// Vectorised 2-round triple32 lattice hash + 12 edge gradients, quintic fade.
fn gamer_noise(p: vec3f) -> f32 {
  let cell = floor(p);
  let ic = vec3u(vec3i(cell));
  let f = p - cell;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  const PX: u32 = 0x8da6b343u;
  const PY: u32 = 0xd8163841u;
  const PZ: u32 = 0xcb1ab31fu;
  let base = ic.x * PX + ic.y * PY + ic.z * PZ;
  var lo = base + vec4u(0u, PX, PY, PX + PY);
  var hi = lo + vec4u(PZ);
  lo = (lo ^ (lo >> vec4u(16u))) * 0x7feb352du;
  hi = (hi ^ (hi >> vec4u(16u))) * 0x7feb352du;
  lo = (lo ^ (lo >> vec4u(15u))) * 0x846ca68bu;
  hi = (hi ^ (hi >> vec4u(15u))) * 0x846ca68bu;
  lo = lo ^ (lo >> vec4u(16u));
  hi = hi ^ (hi >> vec4u(16u));
  let dx = vec4f(f.x, f.x - 1.0, f.x, f.x - 1.0);
  let dy = vec4f(f.y, f.y, f.y - 1.0, f.y - 1.0);
  let p0 = gamer_project4(lo, dx, dy, vec4f(f.z));
  let p1 = gamer_project4(hi, dx, dy, vec4f(f.z - 1.0));
  let z = mix(p0, p1, u.z);
  let y = mix(z.xy, z.zw, u.y);
  return mix(y.x, y.y, u.x);
}

// Resolution weight of an octave (gamer.ts gamerResolve).
fn gamer_resolve(width: f32) -> f32 {
  return 1.0 - smoothstep(0.25, 0.5, width);
}

// The largest eddies follow the layer's height, close to a straight line in
// radius (drive: shape.zw). Octaves wider than they are drop out and the rest
// take their variance: the same turbulence, driven at a smaller size.
// Twin: gamerDrive in gamer.ts.
fn gamer_drive(b: u32, r: f32, drive: vec2f, frequency: f32) -> f32 {
  if (b > 0u || r >= drive.x) { return 1.0; }
  return 1.0 - smoothstep(1.0, 2.0, 1.0 / (max(mix(drive.y, 1.0, r / drive.x), 0.25) * frequency));
}

// A band's four octaves make two sums, 0 and 3, 1 and 2 (gamer.ts GAMER_PAIR). The
// density peaks where both are 0, which is on lines; one sum alone is 0 on closed
// surfaces, and its columns are nets with round holes. The variance in each sum's
// octaves (driven) divides it. Returns the pair's length and rms unresolved sigma.
// Each sum is first standardised (gamer_unit).
// Which of the two sums octave j belongs to, as a unit vector (no indexing by a variable: slow in registers).
fn gamer_own(j: u32) -> vec2f { return select(vec2f(1.0, 0.0), vec2f(0.0, 1.0), ((j ^ (j >> 1u)) & 1u) != 0u); }
fn gamer_unit(sums: vec2f, driven: vec2f, octave_rms: f32) -> vec2f { return sums * inverseSqrt(driven) / octave_rms; }

// Small strands run along the large ones they belong to. The finer bands are read
// at a place shifted by the coarser bands' two sums, which squeezes them where the
// sums change and so draws them out along the coarser lines. No extra read. A named cloud
// (gamer_depth) is small beside the coarsest band, whose squeeze is then the same all over it and
// combed the cloud one way: that shift is left out there (alignment of the strands .22 -> .06). At 0.03 [assumed] the squeeze is 1.1 at
// one sigma, 1.2 at two, which the filter allows for. The contrast of the clouds does
// not depend on it.
const GAMER_WARP: f32 = 0.03;
const GAMER_SQUEEZE: f32 = 1.2;
fn gamer_shift(z: vec2f, f0: f32) -> vec3f { return (z.x * vec3f(0.36, 0.48, 0.8) + z.y * vec3f(0.8, -0.6, 0.0)) * (GAMER_WARP / f0); }

fn gamer_pair(z: vec2f, unresolved: vec2f, driven: vec2f) -> vec2f {
  return vec2f(length(z), min(1.0, sqrt(0.5 * dot(unresolved, 1.0 / driven))));
}

// Length of path one read stands for (scene units), 0 for a point. An octave of
// period p keeps (1 + depth / p)^-0.2 of its variance in that read and the rest
// counts as unresolved. A mean of the noise itself would keep 1 / (1 + depth / p),
// but the density peaks on thin lines, and a column of it stays rough: with 0.2 the
// 16 largest clouds have rms 0.05 0.10 0.16 of ln column at 1-2, 2-4 and 4-8 pc,
// Ophiuchus (Planck) 0.09 0.11 0.14.
const GAMER_PATH: f32 = -0.1;
var<private> gamer_depth: f32 = 0.0;

// The disc's shear of one octave. An eddy gathers the strain of its own turnover, its size over its speed: size^(2/3)
// for speed ~ size^(1/3) (cold clouds, speed ~ size^0.5, would give size^0.5). Small eddies are hardly drawn out.
// Octave k's age is that power of its frequency, carried from octave to octave as the frequency is (one pow a
// sample, not one an octave): times dust_eddy_step(ratio) and GAMER_LAC_AGE[k], from 1 at the first.
// GAMER_LAC_AGE is GAMER_LAC^(-2/3).
const GAMER_LAC_AGE = array<f32, 16>(0.982763726, 1.016782628, 0.980504646, 1.019389724, 0.986736748, 0.993645178, 1.002824022, 1.018436786, 0.978859984, 1.018066851, 1.014610613, 1.001865822, 0.979833924, 1.015037686, 0.980907677, 0.998030361);
fn dust_eddy_step(ratio: f32) -> f32 { return pow(ratio, -0.6666667); }
fn dust_eddy_stretch(strain: f32, age: f32) -> f32 {
  let g = strain * min(age, 1.0);
  return 0.5 * (abs(g) + sqrt(4.0 + g * g));
}
// p: scene point over the top period, z already compressed; angle: the largest eddies'. The point in the frame of
// an octave of that age. Twin: eddyFrame in field.ts.
fn dust_eddy_frame(p: vec3f, angle: f32, age: f32) -> vec3f {
  let a = angle * min(age, 1.0);
  let c = cos(a);
  let s = sin(a);
  return vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
}

// The local shell and measured clouds need two conditional means at
// the same position. The broader footprint can only remove octaves.
// Share all eight lattice hashes per octave and filter each sum separately.
struct GamerBand {
  fine: vec2f,
  coarse: vec2f,
  next: vec2f, // frequency and age of the next band's first octave; x < 0: nothing resolved
  shift: vec3f,
  has_coarse: bool,
}

fn gamer_band(p: vec3f, moved: vec3f, fp: vec2f, sh: vec2f, b: u32, start: vec2f, age_step: f32) -> GamerBand {
  let scale = u_dust_field.scale;
  // Fine and coarse reads of the two sums.
  var fine = vec2f(0);
  var coarse = vec2f(0);
  var left_fine = vec2f(0);
  var left_coarse = vec2f(0);
  var driven = vec2f(0);
  var frequency = start.x;
  var age = start.y;
  var resolved = vec2<bool>(false);
  for (var j = 0u; j < 4u; j++) {
    let k = 4u * b + j;
    let own = gamer_own(j);
    let ak = u_dust_field.amp[b][j] * gamer_drive(b, length(p.xy) * scale.x, u_dust_field.shape.zw, frequency);
    driven += own * (ak * ak);
    let width = fp * max(dust_eddy_stretch(sh.y, age), scale.w) * frequency;
    let w = vec2f(gamer_resolve(width.x), gamer_resolve(width.y)) * pow(1.0 + gamer_depth / scale.x * frequency, GAMER_PATH);
    left_fine += own * ((1.0 - w.x * w.x) * ak * ak);
    left_coarse += own * ((1.0 - w.y * w.y) * ak * ak);
    if (w.x > 0.0) {
      resolved.x = true;
      resolved.y = resolved.y || w.y > 0.;
      let n = ak * gamer_noise(GAMER_ROT[k] * ((dust_eddy_frame(p, sh.x, age) + moved) * frequency) + 17.0 * dust_octave_offset(f32(k)) + 31.0 * u_dust_field.phase.xyz);
      fine += own * (w.x * n);
      coarse += own * (w.y * n);
    }
    frequency *= scale.y * GAMER_LAC[k];
    age *= age_step * GAMER_LAC_AGE[k];
  }
  let rms = u_dust_field.gamer.y;
  let z = gamer_unit(fine, driven, rms);
  return GamerBand(gamer_pair(z, left_fine, driven),
    gamer_pair(gamer_unit(coarse, driven, rms), left_coarse, driven),
    vec2f(select(-1., frequency, resolved.x), age), select(gamer_shift(z, start.x), vec3f(0.0), b == 0u && gamer_depth > 0.0), resolved.y);
}

// Per-band (z_r, sigma_u) for the parity spec: band b at a world point.
fn gamer_sum(world: vec3f, footprint: f32, b: u32) -> vec2f {
  let scale = u_dust_field.scale;
  var f0 = vec2f(1.0);
  let step = dust_eddy_step(scale.y);
  let p = vec3f(world.xy, world.z * scale.w) / scale.x;
  let sh = dust_shear(length(world.xy)) * scale.z;
  let fp = vec2f(max(footprint, 0.0) / scale.x);
  var moved = vec3f(0.0);
  for (var c = 0u; c < b; c++) {
    moved += gamer_band(p, moved, fp * select(1.0, GAMER_SQUEEZE, c > 0u), sh, c, f0, step).shift;
    for (var j = 0u; j < 4u; j++) { f0 *= vec2f(scale.y * GAMER_LAC[4u * c + j], step * GAMER_LAC_AGE[4u * c + j]); }
  }
  return gamer_band(p, moved, fp * select(1.0, GAMER_SQUEEZE, b > 0u), sh, b, f0, step).fine;
}

// Unit-mean filtered density from (z_r, sigma_u) for a filament power
// alpha: exp of the LUT's ln(G / M). Texel centres are clamped because the
// host sampler repeats.
const GAMER_LUT_N: f32 = 64.0;
const GAMER_LUT_NA: f32 = 4.0;
// One LUT slice per band, baked at that band's filament power and floor.
fn gamer_phi(zs: vec2f, band: u32) -> f32 {
  let u = sqrt(min(zs.x, 8.0) / 8.0);
  let w = (f32(band) + 0.5) / GAMER_LUT_NA;
  // Rows sit at sigma_u = j / (N - 1), so sigma_u maps to texel centres exactly.
  let v = (clamp(zs.y, 0.0, 1.0) * (GAMER_LUT_N - 1.0) + 0.5) / GAMER_LUT_N;
  let lo = vec3f(0.5 / GAMER_LUT_N, 0.5 / GAMER_LUT_N, 0.5 / GAMER_LUT_NA);
  let uvw = clamp(vec3f(u, v, w), lo, vec3f(1.0) - lo);
  return exp(dust_tile(uvw, 0.0).x);
}

// world in scene units (galaxy frame, z up); footprint = pixel size at the
// sample in scene units. Returns a unit-mean density multiplier >= 0:
// GAMER structure filtered to the footprint. xy: all bands at the two
// footprints, zw: the first band alone, 350 to 44 pc.
fn dust_pair(world: vec3f, footprint: vec2f) -> vec4f {
  if (u_dust_field.shape.x == 0.0) { return vec4f(1); }
  let scale = u_dust_field.scale;
  let p = vec3f(world.xy, world.z * scale.w) / scale.x;
  let sh = dust_shear(length(world.xy)) * scale.z;
  var fp = max(footprint, vec2f(0)) / scale.x;
  // The coarser strands' shift, added in each octave's own frame.
  var moved = vec3f(0.0);
  // GAMER band cascade: Phi = prod_b G(z_b, sigma_b) / M. A band with no
  // resolved octave filters to exactly 1, and so do all finer bands.
  var phi = vec2f(1);
  var large = vec2f(1);
  var f0 = vec2f(1.0);
  let step = dust_eddy_step(scale.y);
  for (var b = 0u; b < 4u; b++) {
    // GAMER_LAC >= 0.965, so at this ratio every octave is at least
    // as fine as the first. At width 0.5 gamer_resolve is already zero.
    // Keep the ordinary band test for custom ratios without this bound.
    if (scale.y >= 1.04 && fp.x * max(dust_eddy_stretch(sh.y, f0.y), scale.w) * f0.x >= 0.5) { break; }
    let r = gamer_band(p, moved, fp, sh, b, f0, step);
    if (r.next.x < 0.0) { break; }
    phi.x *= gamer_phi(r.fine, b);
    if (r.has_coarse) { phi.y *= gamer_phi(r.coarse, b); }
    f0 = r.next;
    moved += r.shift;
    if (b == 0u) { fp *= GAMER_SQUEEZE; large = phi; }
  }
  return vec4f(phi, large);
}

// Where a galaxy-frame point sits in the pattern. The gas is made in its own
// layer, so its height is taken above the warped midplane (gas map aux.x):
// a change of warp then carries the disc's structure with it. A named cloud
// takes the height above its own centre, which moves with the midplane too.
fn dust_point(p: vec3f, height: f32) -> vec3f { return vec3f(p.xy, height); }

fn dust_field(world: vec3f, footprint: f32) -> f32 {
  return dust_pair(world, vec2f(footprint)).x;
}

// One world-space dust detail field: dust_field(world, footprint), unit mean.
// CPU twin and bake: physics/dust/field.ts (keep both in step).
//
// Points come in as offsets from the host's origin (the camera origin in
// the march), never as galaxy coordinates: an f32 galaxy coordinate is only
// good to 0.001 pc at 8 kpc, 0.1 of the finest octave's cell. The host's
// anchor rows hold the origin's own noise address per octave as an integer
// cell and a remainder (physics/dust/anchor.ts), so the lattice stays fixed
// to the galaxy wherever the origin is (docs/nested-frames.md).
//
// Structure is GAMER (Groeneboom & Dahle 2014 eq. 3); see
// physics/dust/gamer.ts for the model, footprint filtering and LUT.
//
// Host contract: declare `u_dust_field: DustFieldParams` and provide
//   fn dust_tile(uvw: vec3f, lod: f32) -> vec4f
// returning textureSampleLevel (lod 0, linear filtering) of the GAMER
// filter LUT (gamer.ts gamerLut: 64 x 64 x 16 rgba16float), and
//   fn dust_shear(r: f32, dr: f32) -> vec2f
// the differential-rotation backtrace at galactocentric radius r: its angle
// less the angle at the origin's radius, and the strain. dr = r - (radius of
// the origin), without cancellation. With the origin at the centre
// dust_log_spiral_shear(r) below serves. And
//   fn dust_anchor(i: u32) -> vec4f
// row i of the origin's anchor.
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
// The point is relative to the frame point of the origin, so an origin at
// the centre gives the frame point itself.
fn dust_frame(rel: vec3f) -> vec4f { return dust_frame_at(rel, u_dust_field.scale); }

fn dust_frame_at(rel: vec3f, scale: vec4f) -> vec4f {
  let turn = dust_anchor(1u);
  let at = dust_place(rel, scale);
  let m = dust_turn(rel.xy, at.world, at.shear.x);
  let stretch = max(dust_eddy_stretch(at.shear.y), scale.w);
  return vec4f(turn.x * m.x - turn.y * m.y, turn.y * m.x + turn.x * m.y, at.rel.z, stretch);
}

struct DustPlace {
  rel: vec3f,      // offset from the origin, z compressed
  r: f32,          // galactocentric radius
  world: vec2f,    // the point about the axis
  shear: vec2f,    // backtrace angle less the origin's, strain (the largest eddies')
}
fn dust_place(rel: vec3f, scale: vec4f) -> DustPlace {
  let origin = dust_anchor(0u);
  let world = origin.xy + rel.xy;
  let r = length(world);
  let dr = dot(2.0 * origin.xy + rel.xy, rel.xy) / max(r + origin.w, 1e-30);
  return DustPlace(vec3f(rel.xy, rel.z * scale.w), r, world, dust_shear(r, dr) * scale.z);
}

// R(a) world - origin, for world = origin + rel.
fn dust_turn(rel: vec2f, world: vec2f, a: f32) -> vec2f {
  // R(a) world - origin = rel + (R(a) - 1) world. Both terms are as small as
  // the offset, so its relative precision survives. The series keeps sin
  // relatively exact at small angles, where WGSL bounds only its absolute error.
  let h = 0.5 * a;
  let h2 = h * h;
  var sn = h * (1.0 - h2 * (0.166666667 - h2 * 0.00833333333));
  var cs = 1.0 - h2 * (0.5 - h2 * 0.0416666667);
  if (h2 > 0.01) {
    sn = sin(h);
    cs = cos(h);
  }
  let s = 2.0 * sn * cs;
  let v = 2.0 * sn * sn;
  return rel - vec2f(v * world.x + s * world.y, v * world.y - s * world.x);
}

// ---------------------------------------------------------------- origin
// Rows of the origin's anchor (physics/dust/anchor.ts writes them).
const DUST_ANCHOR_FREQ: u32 = 7u;
const DUST_ANCHOR_AGE: u32 = 11u;
const DUST_ANCHOR_TURNS: u32 = 15u;
const DUST_ANCHOR_OCTAVES: u32 = 23u;
// The turns and octaves are kept twice: for the disc's shear, and for the named clouds' smaller one.
const DUST_ANCHOR_SET: u32 = 24u;
const DUST_ANCHOR_ROWS: u32 = 63u;
var<private> dust_anchor_set: u32 = 0u;

// Noise of octave k at dp = frame offset from the origin x the octave's frequency.
fn dust_octave(k: u32, dp: vec3f) -> f32 {
  let at = dust_anchor(dust_anchor_set + DUST_ANCHOR_OCTAVES + k);
  return gamer_noise(bitcast<u32>(at.w), at.xyz + GAMER_ROT[k] * dp);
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
// p counts from the lattice cell whose hash start is `at` (gamerCellHash;
// 0 for the lattice origin): integer addresses never round.
fn gamer_noise(at: u32, p: vec3f) -> f32 {
  let cell = floor(p);
  let ic = vec3u(vec3i(cell));
  let f = p - cell;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  const PX: u32 = 0x8da6b343u;
  const PY: u32 = 0xd8163841u;
  const PZ: u32 = 0xcb1ab31fu;
  let base = at + ic.x * PX + ic.y * PY + ic.z * PZ;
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
fn gamer_own(j: u32) -> vec2f { return vec2f(1.0, 0.0); }
fn gamer_unit(sums: vec2f, driven: vec2f, octave_rms: f32) -> vec2f { return vec2f(sums.x * inverseSqrt(driven.x) / octave_rms, 0.0); }

// Small strands run along the large ones they belong to. The finer bands are read
// at a place shifted by the coarser bands' two sums, which squeezes them where the
// sums change and so draws them out along the coarser lines. No extra read. A named cloud
// (gamer_depth) is small beside the coarsest band, whose squeeze is then the same all over it and
// combed the cloud one way: that shift is left out there (alignment of the strands .22 -> .06). At 0.03 [assumed] the squeeze is 1.1 at
// one sigma, 1.2 at two, which the filter allows for. The contrast of the clouds does
// not depend on it.
const GAMER_WARP: f32 = 0.0;
const GAMER_SQUEEZE: f32 = 1.0;
// f0: the band's first frequency; the shift comes in scene units.
fn gamer_shift(z: vec2f, f0: f32) -> vec3f { return (z.x * vec3f(0.36, 0.48, 0.8) + z.y * vec3f(0.8, -0.6, 0.0)) * (GAMER_WARP / f0); }

fn gamer_pair(z: vec2f, unresolved: vec2f, driven: vec2f) -> vec2f {
  return vec2f(length(z), min(1.0, sqrt(unresolved.x / driven.x)));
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
// The octaves' ages, 1 at the first, are rows of the anchor. strain: the largest eddies' times that age.
fn dust_eddy_stretch(strain: f32) -> f32 { return 0.5 * (abs(strain) + sqrt(4.0 + strain * strain)); }
// The point in octave k's frame, less the origin in that frame. angle: the octave's backtrace at the point
// less that at the origin. Twin: eddyFrame in field.ts.
fn dust_eddy_frame(rel: vec3f, world_xy: vec2f, angle: f32, k: u32) -> vec3f {
  let m = dust_turn(rel.xy, world_xy, angle);
  let pair = dust_anchor(dust_anchor_set + DUST_ANCHOR_TURNS + k / 2u);
  let turn = select(pair.xy, pair.zw, (k & 1u) != 0u);
  return vec3f(turn.x * m.x - turn.y * m.y, turn.y * m.x + turn.x * m.y, rel.z);
}

// The local shell and measured clouds need two conditional means at
// the same position. The broader footprint can only remove octaves.
// Share all eight lattice hashes per octave and filter each sum separately.
struct GamerBand {
  fine: vec2f,
  coarse: vec2f,
  next: bool,      // some octave is resolved
  shift: vec3f,    // scene units
  has_coarse: bool,
}

// rel: offset from the origin, z compressed; world_xy: the point about the galaxy's axis; moved, fp in scene units.
fn gamer_band(rel: vec3f, world_xy: vec2f, r: f32, moved: vec3f, fp: vec2f, sh: vec2f, b: u32) -> GamerBand {
  let scale = u_dust_field.scale;
  let freq = dust_anchor(DUST_ANCHOR_FREQ + b);
  let age = dust_anchor(DUST_ANCHOR_AGE + b);
  // Fine and coarse reads of the two sums.
  var fine = vec2f(0);
  var coarse = vec2f(0);
  var left_fine = vec2f(0);
  var left_coarse = vec2f(0);
  var driven = vec2f(0);
  var resolved = vec2<bool>(false);
  for (var j = 0u; j < 4u; j++) {
    let k = 4u * b + j;
    let own = gamer_own(j);
    let ak = u_dust_field.amp[b][j] * gamer_drive(b, r, u_dust_field.shape.zw, freq[j] * scale.x);
    driven += own * (ak * ak);
    let width = fp * max(dust_eddy_stretch(sh.y * age[j]), scale.w) * freq[j];
    let w = vec2f(gamer_resolve(width.x), gamer_resolve(width.y)) * pow(1.0 + gamer_depth * freq[j], GAMER_PATH);
    left_fine += own * ((1.0 - w.x * w.x) * ak * ak);
    left_coarse += own * ((1.0 - w.y * w.y) * ak * ak);
    if (w.x > 0.0) {
      resolved.x = true;
      resolved.y = resolved.y || w.y > 0.;
      let n = ak * dust_octave(k, (dust_eddy_frame(rel, world_xy, sh.x * age[j], k) + moved) * freq[j]);
      fine += own * (w.x * n);
      coarse += own * (w.y * n);
    }
  }
  let rms = u_dust_field.gamer.y;
  let z = gamer_unit(fine, driven, rms);
  return GamerBand(gamer_pair(z, left_fine, driven),
    gamer_pair(gamer_unit(coarse, driven, rms), left_coarse, driven),
    resolved.x, select(gamer_shift(z, freq.x), vec3f(0.0), b == 0u && gamer_depth > 0.0), resolved.y);
}

// Per-band (z_r, sigma_u) for the parity spec: band b at an offset from the origin.
fn gamer_sum(rel: vec3f, footprint: f32, b: u32) -> vec2f {
  let at = dust_place(rel, u_dust_field.scale);
  let fp = vec2f(max(footprint, 0.0));
  var moved = vec3f(0.0);
  for (var c = 0u; c < b; c++) {
    moved += gamer_band(at.rel, at.world, at.r, moved, fp * select(1.0, GAMER_SQUEEZE, c > 0u), at.shear, c).shift;
  }
  return gamer_band(at.rel, at.world, at.r, moved, fp * select(1.0, GAMER_SQUEEZE, b > 0u), at.shear, b).fine;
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

// rel: offset from the origin in scene units (galaxy axes, z up); footprint
// = pixel size at the sample in scene units. Returns a unit-mean density multiplier >= 0:
// GAMER structure filtered to the footprint. xy: all bands at the two
// footprints, zw: the first band alone, 350 to 44 pc.
fn dust_pair(rel: vec3f, footprint: vec2f) -> vec4f {
  if (u_dust_field.shape.x == 0.0) { return vec4f(1); }
  let scale = u_dust_field.scale;
  let at = dust_place(rel, scale);
  var fp = max(footprint, vec2f(0));
  // The coarser strands' shift, added in each octave's own frame.
  var moved = vec3f(0.0);
  // GAMER band cascade: Phi = prod_b G(z_b, sigma_b) / M. A band with no
  // resolved octave filters to exactly 1, and so do all finer bands.
  var phi = vec2f(1);
  var large = vec2f(1);
  for (var b = 0u; b < 4u; b++) {
    // GAMER_LAC >= 0.965, so at this ratio every octave is at least
    // as fine as the first. At width 0.5 gamer_resolve is already zero.
    // Keep the ordinary band test for custom ratios without this bound.
    let first = dust_anchor(DUST_ANCHOR_FREQ + b).x;
    if (scale.y >= 1.04 && fp.x * max(dust_eddy_stretch(at.shear.y * dust_anchor(DUST_ANCHOR_AGE + b).x), scale.w) * first >= 0.5) { break; }
    let r = gamer_band(at.rel, at.world, at.r, moved, fp, at.shear, b);
    if (!r.next) { break; }
    phi.x *= gamer_phi(r.fine, b);
    if (r.has_coarse) { phi.y *= gamer_phi(r.coarse, b); }
    moved += r.shift;
    if (b == 0u) { fp *= GAMER_SQUEEZE; large = phi; }
  }
  return vec4f(phi, large);
}

// Where a point sits in the pattern. The gas is made in its own
// layer, so its height is taken above the warped midplane (gas map aux.x):
// a change of warp then carries the disc's structure with it. A named cloud
// takes the height above its own centre, which moves with the midplane too.
// mid: height of that plane in the galaxy.
fn dust_point(rel: vec3f, mid: f32) -> vec3f { return vec3f(rel.xy, rel.z - mid); }

fn dust_field(rel: vec3f, footprint: f32) -> f32 {
  return dust_pair(rel, vec2f(footprint)).x;
}

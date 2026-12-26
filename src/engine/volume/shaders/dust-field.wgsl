// One world-space dust detail field: dust_field(world, footprint), unit mean.
// CPU twin and bake: makers/galaxy/physics/dust/field.ts (keep both in step).
//
// Points come in as offsets from the host's origin (the camera origin in
// the march), never as galaxy coordinates: an f32 galaxy coordinate is only
// good to 0.001 pc at 8 kpc, 0.1 of the finest octave's cell. The host's
// anchor rows hold the origin's own noise address per octave as an integer
// cell and a remainder (makers/galaxy/physics/dust/anchor.ts), so the lattice stays fixed
// to the galaxy wherever the origin is (docs/nested-frames.md).
//
// Structure is GAMER (Groeneboom & Dahle 2014 eq. 3); see
// makers/galaxy/physics/dust/gamer.ts for the model, footprint filtering and LUT.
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
//   fn dust_mid(mid: f32) -> f32
// the height of the layer the pattern is told from (dust_point).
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
  phase: vec4f,   // xyz noise phase (seed), w 1 where heights count from the galaxy's plane, not from the warped layer (dust_mid)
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

// ---------------------------------------------------------------- origin
// Rows of the origin's anchor (makers/galaxy/physics/dust/anchor.ts writes them): the origin
// and its place in the backtrace table, the octaves' frequencies, then the
// origin's turn and its own address in each octave. Named clouds are sheared
// for a shorter time than the disc, so the origin has another address in
// their pattern: they read a second set (dust_anchor_set, DUST_ANCHOR_SET).
const DUST_ANCHOR_FREQ: u32 = 7u;
const DUST_ANCHOR_TURN: u32 = 11u;
const DUST_ANCHOR_OCTAVES: u32 = 12u;
const DUST_ANCHOR_SET: u32 = 17u;
const DUST_ANCHOR_ROWS: u32 = 45u;
var<private> dust_anchor_set: u32 = 0u;

// Sheared flow frame: rotate by the backtraced angle (times the multiplier,
// e.g. more turnovers where the field is ordered). xyz: the point there, relative
// to the frame point of the origin, so an origin at the centre gives the frame
// point itself; w: the map's largest stretch, which sets the filter. r: galactocentric radius.
struct DustPlace { q: vec4f, r: f32 }
fn dust_place(rel: vec3f, scale: vec4f) -> DustPlace {
  let origin = dust_anchor(0u);
  let turn = dust_anchor(dust_anchor_set + DUST_ANCHOR_TURN);
  let world = origin.xy + rel.xy;
  let r = length(world);
  let dr = dot(2.0 * origin.xy + rel.xy, rel.xy) / max(r + origin.w, 1e-30);
  let sh = dust_shear(r, dr) * scale.z;
  // R(a) world - origin = rel + (R(a) - 1) world. Both terms are as small as
  // the offset, so its relative precision survives. The series keeps sin
  // relatively exact at small angles, where WGSL bounds only its absolute error.
  let h = 0.5 * sh.x;
  let h2 = h * h;
  var sn = h * (1.0 - h2 * (0.166666667 - h2 * 0.00833333333));
  var cs = 1.0 - h2 * (0.5 - h2 * 0.0416666667);
  if (h2 > 0.01) {
    sn = sin(h);
    cs = cos(h);
  }
  let s = 2.0 * sn * cs;
  let v = 2.0 * sn * sn;
  let m = rel.xy - vec2f(v * world.x + s * world.y, v * world.y - s * world.x);
  let stretch = max(0.5 * (abs(sh.y) + sqrt(4.0 + sh.y * sh.y)), scale.w);
  return DustPlace(vec4f(turn.x * m.x - turn.y * m.y, turn.y * m.x + turn.x * m.y, rel.z * scale.w, stretch), r);
}
fn dust_frame(rel: vec3f) -> vec4f { return dust_place(rel, u_dust_field.scale).q; }

// Noise of octave k at dp = frame offset from the origin x the octave's frequency.
fn dust_octave(k: u32, dp: vec3f) -> f32 {
  let start = dust_anchor(dust_anchor_set + DUST_ANCHOR_OCTAVES + k);
  return gamer_noise(bitcast<u32>(start.w), start.xyz + GAMER_ROT[k] * dp);
}

// ---------------------------------------------------------------- GAMER
// Twin of makers/galaxy/physics/dust/gamer.ts: keep in step.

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

// A band's sum in units of its own rms, and the rms of what it left out. The
// variance in its octaves (driven) divides both.
fn gamer_unit(sum: f32, unresolved: f32, driven: f32, octave_rms: f32) -> vec2f {
  return vec2f(abs(sum) / (sqrt(driven) * octave_rms), min(1.0, sqrt(unresolved / driven)));
}

// Length of path one read stands for (scene units), 0 for a point. An octave of
// period p keeps (1 + depth / p)^-0.2 of its variance in that read and the rest
// counts as unresolved.
const GAMER_PATH: f32 = -0.1;
var<private> gamer_depth: f32 = 0.0;

// Gas a cloud has drawn in came from another place, and the largest eddies came with it. Turbulence remakes an eddy in
// about its own crossing time, and eddies smaller than their distance from the cloud's middle turn over faster than the
// cloud draws them in: those are read where the gas is now. at: that place in the flow frame; inner: the width (scene
// units) that parts the two sizes, over the octave where gamer_resolve falls, 0 if nothing was drawn in; stretch: lengths
// there over lengths here. Twin: Drawn in gamer.ts.
struct GamerHere { at: vec3f, inner: f32, stretch: f32 }
// Share of an octave's variance that came with the gas. span: the octave's frequency times the frame's stretch.
fn gamer_came(here: GamerHere, span: f32) -> f32 {
  if (here.inner <= 0.0) { return 1.0; }
  return gamer_resolve(here.inner * span);
}
// One octave's noise. born: where the gas came from, in the flow frame. Where both places count their sum keeps
// the variance; exp: how alike they are, for noise of one wavelength.
fn gamer_eddy(k: u32, born: vec3f, here: GamerHere, came: f32, frequency: f32) -> f32 {
  var x = 0.0;
  if (came > 0.0) { x = dust_octave(k, born * frequency); }
  if (came >= 1.0) { return x; }
  let y = dust_octave(k, here.at * frequency);
  if (came <= 0.0) { return y; }
  let d = (born - here.at) * frequency;
  return (sqrt(came) * x + sqrt(1.0 - came) * y) / sqrt(1.0 + 2.0 * exp(-6.6 * dot(d, d)) * sqrt(came * (1.0 - came)));
}

// The local shell and measured clouds need two conditional means at
// the same position. The broader footprint can only remove octaves.
// Share all eight lattice hashes per octave and filter each sum separately.
struct GamerBand {
  fine: vec2f,
  coarse: vec2f,
  has_fine: bool,
  has_coarse: bool,
  came: f32, // of the band's first octave
}

// fp in scene units.
fn gamer_band(p: DustPlace, fp: vec2f, b: u32, here: GamerHere) -> GamerBand {
  var sum = vec2f(0);
  var unresolved = vec2f(0);
  var driven = 0.0;
  var resolved = vec2<bool>(false);
  var first = 1.0;
  let freq = dust_anchor(DUST_ANCHOR_FREQ + b);
  for (var j = 0u; j < 4u; j++) {
    let k = 4u * b + j;
    let ak = u_dust_field.amp[b][j] * gamer_drive(b, p.r, u_dust_field.shape.zw, freq[j] * u_dust_field.scale.x);
    driven += ak * ak;
    let span = p.q.w * freq[j];
    let came = gamer_came(here, span);
    if (j == 0u) { first = came; }
    let width = fp * (span * mix(1.0, here.stretch, came));
    let w = vec2f(gamer_resolve(width.x), gamer_resolve(width.y)) * pow(1.0 + gamer_depth * freq[j], GAMER_PATH);
    unresolved += (1.0 - w * w) * ak * ak;
    if (w.x > 0.0) {
      resolved.x = true;
      resolved.y = resolved.y || w.y > 0.;
      sum += w * ak * gamer_eddy(k, p.q.xyz, here, came, freq[j]);
    }
  }
  let rms = u_dust_field.gamer.y;
  return GamerBand(gamer_unit(sum.x, unresolved.x, driven, rms), gamer_unit(sum.y, unresolved.y, driven, rms), resolved.x, resolved.y, first);
}

// Per-band (z_r, sigma_u) for the parity spec: band b at an offset from the origin.
fn gamer_sum(rel: vec3f, footprint: f32, b: u32) -> vec2f {
  let p = dust_place(rel, u_dust_field.scale);
  return gamer_band(p, vec2f(max(footprint, 0.0)), b, GamerHere(p.q.xyz, 0.0, 1.0)).fine;
}

// ln of the unit-mean filtered density from (z_r, sigma_u) for a filament power
// alpha: the LUT's ln(G / M). Texel centres are clamped because the
// host sampler repeats.
const GAMER_LUT_N: f32 = 64.0;
const GAMER_LUT_NA: f32 = 4.0;
// One LUT slice per band, baked at that band's filament power and floor.
fn gamer_ln_phi(zs: vec2f, band: u32) -> f32 {
  let u = sqrt(min(zs.x, 8.0) / 8.0);
  let w = (f32(band) + 0.5) / GAMER_LUT_NA;
  // Rows sit at sigma_u = j / (N - 1), so sigma_u maps to texel centres exactly.
  let v = (clamp(zs.y, 0.0, 1.0) * (GAMER_LUT_N - 1.0) + 0.5) / GAMER_LUT_N;
  let lo = vec3f(0.5 / GAMER_LUT_N, 0.5 / GAMER_LUT_N, 0.5 / GAMER_LUT_NA);
  let uvw = clamp(vec3f(u, v, w), lo, vec3f(1.0) - lo);
  return dust_tile(uvw, 0.0).x;
}
// Set by dust_pair: ln of each band's density between the two footprints, times the size of its clumps (scene units), summed.
var<private> dust_lag: f32 = 0.0;

// GAMER_LAC >= 0.965, so at this ratio every octave of a band is at least as fine
// as its first: with that one gone (gamer_resolve is zero at width 0.5) the band is.
// Custom ratios without this bound keep the ordinary band test. Gas drawn in from
// a smaller place (stretch below 1) is filtered less there: width takes that in.
fn gamer_gone(width: f32, ratio: f32) -> bool { return ratio >= 1.04 && width >= 0.5; }

// rel: offset from the origin in scene units (galaxy axes, z up; dust_point); footprint
// = pixel size at the sample in scene units. Returns a unit-mean density multiplier >= 0:
// GAMER structure filtered to the footprint. xy: all bands at the two
// footprints, zw: the first band alone, 350 to 44 pc.
fn dust_pair(rel: vec3f, footprint: vec2f) -> vec4f { return dust_pair_drawn(rel, footprint, rel, 0.0, 1.0); }
// The same where a cloud drew the gas in: rel is where it came from, now where it is, inner and stretch as GamerHere
// has them. The footprints are sizes at `now`.
fn dust_pair_drawn(rel: vec3f, footprint: vec2f, now: vec3f, inner: f32, stretch: f32) -> vec4f {
  dust_lag = 0.0;
  if (u_dust_field.shape.x == 0.0) { return vec4f(1); }
  let scale = u_dust_field.scale;
  let p = dust_place(rel, scale);
  let fp = max(footprint, vec2f(0));
  var here = GamerHere(p.q.xyz, inner, stretch);
  if (inner > 0.0) { here.at = dust_place(now, scale).q.xyz; }
  // GAMER band cascade: Phi = prod_b G(z_b, sigma_b) / M. A band with no
  // resolved octave filters to exactly 1, and so do all finer bands.
  var ln = vec2f(0);
  var large = vec2f(0);
  for (var b = 0u; b < 4u; b++) {
    let first = dust_anchor(DUST_ANCHOR_FREQ + b).x;
    if (gamer_gone(fp.x * p.q.w * first * min(1.0, stretch), scale.y)) { break; }
    let r = gamer_band(p, fp, b, here);
    // Eddies younger than a dense cloud are not stretched, so finer bands may still be seen there.
    if (!r.has_fine) { if (inner > 0.0) { continue; } break; }
    let x = gamer_ln_phi(r.fine, b);
    let y = select(0.0, gamer_ln_phi(r.coarse, b), r.has_coarse);
    ln += vec2f(x, y);
    dust_lag += (x - y) * min(1.0 / (first * mix(1.0, stretch, r.came)), footprint.y);
    if (b == 0u) { large = ln; }
  }
  return exp(vec4f(ln, large));
}

// Where a point sits in the pattern, as an offset from the origin. The gas is
// made in its own layer, so its height is taken above the warped midplane (gas
// map aux.x), `mid` above the plane z = 0: a change of warp then carries the
// disc's structure with it. A named cloud takes the height above its own
// centre, which moves with the midplane too.
// #wraps dust_point
fn dust_point(rel: vec3f, mid: f32) -> vec3f { return vec3f(rel.xy, rel.z - dust_mid(mid)); }

fn dust_field(rel: vec3f, footprint: f32) -> f32 {
  return dust_pair(rel, vec2f(footprint)).x;
}

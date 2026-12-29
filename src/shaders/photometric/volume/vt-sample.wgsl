// VolumeSampler v1 (BRICKS.md section 7.1, revision 3b). FROZEN after the
// first S1 commit: signatures and VtRay/VtSpan/VtPhys/VtPrimHits change
// only with every consumer agent's sign-off and a twin update in the same
// commit (photometric/volume/sample-twin.ts). Internals may change freely.
//
// Every volumetric quantity is read through these functions: the march,
// every readback, lighting fills and (through the twin) CPU taps and tests.
// Host: bind group 1 as volume/bindings.ts VT_BINDINGS (vt-traverse.wgsl
// declares it). The host must not declare u_dust_field, dust_tile or
// dust_shear: the sampler owns GAMER per system.
//
// Origin: world points are offsets from the camera origin (cameraFrame's
// origin; volume/host.ts setOrigin). vt_dir_to_local of a point is its offset
// in the system's axes, small near the camera and precise there; vt_to_local
// adds the origin's own f32 position. Noise and brick texels take the
// offset, smooth fields (maps, heights, halo) the position.
// Units: camera-relative world coordinates in; VtPhys densities per world
// unit (kappa: tau_V per world unit; neb.xy: normalized H II and DIG profiles per
// world unit^3, multiplied by the projected catalogue sums in neb_emit3).
// #import ../dust-field.wgsl
// #import ./vt-traverse.wgsl
// #import ./vt-neb.wgsl
// #import ./dust-ir.wgsl

struct VtRay {
  o: vec3f, t0: f32,       // camera-relative origin; entry t
  d: vec3f, t1: f32,       // un-normalised direction (axial t, as live; d_len = |d|); exit t
  fp0: f32, fp_rate: f32,  // footprint(t) = fp0 + fp_rate * t (world units)
  jitter: f32, _p: f32,    // per-pixel decorrelated offset in [0, 1)
}
struct VtCursor {          // private state; fields are not part of the contract
  ray: VtRay, t: f32,
  n_inst: u32, inst: array<u32, 4>, t_in: array<f32, 4>, t_out: array<f32, 4>,
  node: array<u32, 4>, t_exit: array<f32, 4>,
  reach: f32,              // max |local origin| / |local dir| over instances (nudge scale)
}
struct VtSpan {
  t0: f32, t1: f32,
  n: u32,                         // active instances (0 = past the last system)
  sys: array<u32, 4>, node: array<u32, 4>,
  kappa_max: f32, kappa_min: f32, // smooth kappa_V bounds x Phi bounds at this footprint (per world unit)
  emis_max: f32,                  // emissivity bound, any frame band (incl. phi_max of young bins, A)
  step_dust: f32, step_star: f32, // safe steps (world units) from curvature bounds (7.3)
  level: f32,                     // fractional level read at t0
  prims: vec2u,                   // (first, count) of prims of the first instance's node
}
struct VtPhys {
  p: vec3f, sys: u32,             // sample point (camera-relative) and the dominant system
  kappa: vec4f,                   // kappa_V per sheet phase (H2, cold, warm, lifted), x Phi, x cavity
  kappa_clumped: f32, kappa_halo: f32,
  s2: f32,                        // unresolved log-density variance at this footprint (closure input; 3.5)
  phi: vec2f,                     // GAMER multiplier (diffuse, clumped)
  mass: array<vec4f, 2>,          // formed stellar mass per age bin (8; 4.4, population basis)
  mh: vec4f,                      // stellar [M/H] per bin group (A1: bins 0-3, 4, 5, 6)
  neb: vec4f,                     // j_rec H II smooth, j_rec DIG, x_ion, 12+log(O/H)
}
// prim: index into vt_prims_buf, so a shell's (log U, age, O/H) reaches neb_weight.
struct VtPrimHit { t: f32, tau_v: f32, j_rec: f32, kind: u32, prim: u32 }
struct VtPrimHits { n: u32, hit: array<VtPrimHit, 16> }

const VT_PRIM_CLOUD: u32 = 1u;
const VT_PRIM_CAVITY: u32 = 2u;
const VT_PRIM_HII: u32 = 3u;
const VT_PRIM_SUM: u32 = 5u;
// Where a region's rows are (0: it has none, and is its summed light) and how much of it is drawn from them (hii-gpu.ts, rowShares).
struct HiiSeat { row: u32, share: f32 }
fn vt_hii_seat(q: VtPrim) -> HiiSeat {
  let all = vt_tables[VT_FRAME_REGIONS];
  let i = u32(q.params.x);
  if (all.z <= 0.0) { return HiiSeat(u32(all.x) + 12u * i, 1.0); }
  let row = u32(vt_tables[u32(all.z) + i / 4u][i % 4u]);
  if (row == 0u) { return HiiSeat(0u, 0.0); }
  return HiiSeat(row, vt_hii_share((row - u32(all.x)) / 12u));
}
fn vt_hii_share(seat: u32) -> f32 {
  let all = vt_tables[VT_FRAME_REGIONS];
  return select(vt_tables[u32(all.w) + seat / 4u][seat % 4u], 1.0, all.z <= 0.0);
}
const VT_PRIM_CLUSTER: u32 = 4u;
const VT_PRIM_SHELL: u32 = 7u;
const VT_PRIM_PN: u32 = 8u;
const VT_PRIM_BOX: u32 = 9u;

// ------------------------------------------------------------ per-system GAMER host
var<private> vt_loaded: u32 = 0xFFFFFFFFu;
var<private> u_dust_field: DustFieldParams;
var<private> vt_sys_row: u32;

fn vt_load(sys: u32) {
  if (sys == vt_loaded) { return; }
  vt_loaded = sys;
  let r = vt_systems[sys].tables.x;
  vt_sys_row = r;
  // Field by field (the WGSL interpreter in the unit tests drops array-valued constructor args).
  u_dust_field.scale = vt_tables[r];
  u_dust_field.shape = vt_tables[r + 1u];
  u_dust_field.phase = vt_tables[r + 2u];
  for (var k = 0u; k < 4u; k++) { u_dust_field.amp[k] = vt_tables[r + 3u + k]; }
  u_dust_field.gamer = vt_tables[r + 7u];
}

fn dust_tile(uvw: vec3f, lod: f32) -> vec4f {
  return textureSampleLevel(t_gamer_lut, s_vt, uvw, lod);
}

fn dust_anchor(i: u32) -> vec4f { return vt_tables[vt_sys_row + VT_SYS_ANCHOR + i]; }

// Differential-rotation backtrace (angle less the origin's, strain) at radius
// r: 16 nodes in sqrt R. Near the origin the angle comes from du and the
// distance to the knot between, never from two table angles.
fn dust_shear(r: f32, dr: f32) -> vec2f {
  let at = dust_anchor(1u);
  let seg = dust_anchor(2u);
  let u = min(sqrt(r * at.w), 15.);
  let i = min(u32(u), 14u);
  let j = i + 1u;
  let a = dust_anchor(3u + i / 4u)[i % 4u];
  let b = dust_anchor(3u + j / 4u)[j % 4u];
  // u less the origin's, held at the table's end.
  let du = min(at.w * (dr + seg.x) / max(u + at.z, 1e-30), 14. - seg.y + seg.w);
  // Measure from the origin inside its own segment, else from the knot on its side.
  let n = f32(i) - seg.y;
  var base = vec2f(0.);
  if (n > 0.) { base = vec2f(a, n - 1. + seg.w); }
  if (n < 0.) { base = vec2f(b, n + 1. - seg.z); }
  return vec2f(base.x + (b - a) * (du - base.y), .5 * u * abs(b - a));
}

// ------------------------------------------------------------ reconstruction kernels (4.2)
fn vt_sech2(d: f32, h: f32) -> f32 {
  let rate = 1.813799364 / h;
  let e = exp(-abs(d) * rate);
  return rate * e / ((1.0 + e) * (1.0 + e));
}
fn vt_gauss(d: f32, h: f32) -> f32 { return exp(-0.5 * (d / h) * (d / h)) / (2.506628275 * h); }
fn vt_expp(d: f32, h: f32) -> f32 { return exp(-abs(d) / h) / (2.0 * h); }
// Cumulative profiles, centred (from -1/2 to 1/2).
fn vt_sech2_cdf(d: f32, h: f32) -> f32 { return 0.5 * tanh(clamp(0.906899682 * d / h, -20.0, 20.0)); }
fn vt_erf(x: f32) -> f32 {
  // Abramowitz & Stegun 7.1.26 (|error| < 1.5e-7).
  let t = 1.0 / (1.0 + 0.3275911 * abs(x));
  let y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x);
  return select(-y, y, x >= 0.0);
}
fn vt_gauss_cdf(d: f32, h: f32) -> f32 { return 0.5 * vt_erf(d / (1.414213562 * h)); }
fn vt_exp_cdf(d: f32, h: f32) -> f32 { return 0.5 * sign(d) * (1.0 - exp(-abs(d) / h)); }
// Differences cdf(db) - cdf(da) without cancellation far from the sheet, where
// both cumulative values sit near +-1/2: tanh b - tanh a = sinh(b - a) / (cosh a cosh b),
// and the exponential's tails subtract directly on one side of the sheet.
fn vt_sech2_cdf_diff(da: f32, db: f32, h: f32) -> f32 {
  let a = clamp(0.906899682 * da / h, -20.0, 20.0);
  let b = clamp(0.906899682 * db / h, -20.0, 20.0);
  // In exponentials (sinh and cosh written out): (e^D - e^-D) / ((e^a + e^-a)(e^b + e^-b)), D = b - a.
  return (exp(b - a) - exp(a - b)) / ((exp(a) + exp(-a)) * (exp(b) + exp(-b)));
}
fn vt_exp_cdf_diff(da: f32, db: f32, h: f32) -> f32 {
  if (da * db > 0.0) { return 0.5 * sign(da) * (exp(-abs(da) / h) - exp(-abs(db) / h)); }
  return vt_exp_cdf(db, h) - vt_exp_cdf(da, h);
}

fn vt_gas_row(u: f32, k: u32) -> vec4f {
  let x = clamp(u * f32(VT_GAS_TABLE) - 0.5, 0.0, f32(VT_GAS_TABLE - 1));
  let i = min(u32(floor(x)), u32(VT_GAS_TABLE - 2));
  let r = vt_sys_row + VT_SYS_GAS;
  return mix(vt_tables[r + 2u * i + k], vt_tables[r + 2u * (i + 1u) + k], x - f32(i));
}

// ------------------------------------------------------------ gas maps (read directly)
// The sheet amplitudes, clumped H2 and the mid-plane come straight from the
// 2D gas maps at the sample's footprint (the maps' own box-filtered mips),
// summed over the system's preimage components: the bricks never resample
// them. Twin: sample-twin.ts gasDirect; fill: vt-fill.wgsl vt_gas_fp.
// Every gas-map read goes through these two (the unit tests substitute a
// manual trilinear over closed-form texels). One hardware trilinear sample per
// map: x = log radius (clamp), y = azimuth (repeat), lod between box mips.
fn vt_gas_sample(layer: u32, u: f32, v: f32, lod: f32) -> vec4f { return textureSampleLevel(t_gas, s_gas, vec2f(u, v), i32(layer), lod); }
fn vt_gas_levels() -> u32 { return textureNumLevels(t_gas); }
// Interpolated row k (0 heights + arm phase, 1 variances) of a gas block at radius coordinate u.
fn vt_gas_block_row(gb: u32, u: f32, k: u32) -> vec4f {
  let x = clamp(u * f32(VT_GAS_TABLE) - 0.5, 0.0, f32(VT_GAS_TABLE - 1));
  let i = min(u32(floor(x)), u32(VT_GAS_TABLE - 2));
  return mix(vt_tables[gb + 4u + 2u * i + k], vt_tables[gb + 4u + 2u * (i + 1u) + k], x - f32(i));
}
// young: star-forming weight; dig: the same light spread over the diffuse ionised layer (gas-maps.ts spreadDig).
struct VtGasDirect { a: vec4f, clumped: f32, d: f32, young: f32, dig: f32, calm: f32 }
// Step hint for a host march (private, not part of the contract): set
// vt_hint_dl to the ray's local direction before vt_sample; vt_gas_direct
// leaves the smallest |distance to a sheet| / |rate the ray crosses it| over
// the components in vt_hint.x, 1 / the fastest crossing rate in vt_hint.y,
// and vt_sample the thinnest layer height (local units) in vt_hint.z.
var<private> world_direction: vec3f; var<private> vt_hint_dl: vec3f;
var<private> vt_hint: vec3f;
// Ray t from the sample to where its step ends (set by the march). The distance in
// the hint is taken there, so the next step's length does not follow the jitter: a
// partition that does leaves an error that repeats with the ray's entry into a node.
var<private> vt_ahead: f32 = 0.0;
// Face-on amplitudes per phase (H2, cold, warm, lifted; local units), clumped
// H2, and d = z - z0 of the primary sheet at local pl, footprint fpl (local).
fn vt_gas_direct(sys: u32, pl: vec3f, fpl: f32) -> VtGasDirect {
  var g = VtGasDirect(vec4f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0);
  let r0 = vt_systems[sys].tables.x + VT_SYS_COMP;
  let nc = min(bitcast<u32>(vt_tables[r0 + 4u].w), VT_MAX_COMP);
  for (var c = 0u; c < nc; c++) {
    let cr = r0 + c * VT_COMP_ROWS_SYS;
    let q = mat4x3f(vt_tables[cr].xyz, vt_tables[cr + 1u].xyz, vt_tables[cr + 2u].xyz, vt_tables[cr + 3u].xyz) * vec4f(pl, 1.0);
    let info = bitcast<vec4u>(vt_tables[cr + 4u]);
    let geo = vt_tables[cr + 5u];
    let gb = info.z;
    let geom = vt_tables[gb];
    let r = max(length(q.xy), 1e-9);
    let u = log(r / geom.x) / geom.y;
    let turns = (atan2(q.y, q.x) - vt_gas_block_row(gb, u, 0u).w) / 6.283185307;
    let v = turns - floor(turns);
    // The mip whose texel matches the footprint (radial r ln-span / n_r, azimuthal 2 pi r / n_phi).
    let texel = r * max(geom.y / geom.z, 6.283185307 / geom.w);
    let levels = vt_gas_levels();
    let lod = clamp(log2(max(fpl * geo.x, 1e-30) / texel), 0.0, f32(levels - 1u));
    let map = vt_gas_sample(2u * info.x, u, v, lod);
    let aux = vt_gas_sample(2u * info.x + 1u, u, v, lod);
    let edge = clamp((1.0 - u) * geom.z, 0.0, 1.0) * geo.y;
    let rate = abs(dot(vec3f(vt_tables[cr].z, vt_tables[cr + 1u].z, vt_tables[cr + 2u].z), vt_hint_dl)) / geo.x;
    vt_hint = vec3f(min(vt_hint.x, abs(q.z - aux.x) / geo.x / max(rate, 1e-30)), min(vt_hint.y, 1.0 / max(rate, 1e-30)), vt_hint.z);
    g.a += map * edge;
    g.clumped += aux.w * edge;
    // aux.z is SFR / total SFR per unit area (prepareGasMaps).
    g.young += aux.z * edge * geo.x * geo.x;
    g.dig += aux.y * edge * geo.x * geo.x;
    if ((info.y & 1u) != 0u) { g.d = (q.z - aux.x) / geo.x; }
  }
  return g;
}

// Layer heights at a local point (local units): H2, cold, warm, lifted; and DIG.
// Structure of a named cloud's column over its smooth mean. The column runs
// through the whole cloud, so it averages three places along the ray, at 0 and
// +-1.22 sigma (`along`: 1 sigma of path): equal weights, right to third order
// for a Gaussian, and each stands for the path to the next (gamer_depth). A
// place alone is a cut through the pattern, and drew its thin walls as threads. A cloud lives a shorter time than the largest
// eddies, so its pattern has less of their shear. Twin: VtTwin.cloudDetail.
// mean: that mean, tau_V. A ray near the Sun crosses 8 clouds, most of them through outskirts too thin for the eye:
// structure of a depth t changes the light by about t/3. Under VT_CLOUD_FAINT the column stays smooth. Up to
// VT_CLOUD_THICK one place stands for the whole path; the filter (gamer_depth) then takes the detail down by as much
// as the path averages it. Three of four noise reads went to these.
const VT_CLOUD_FAINT: f32 = 5e-3;
const VT_CLOUD_THICK: f32 = 0.03;
const VT_CLOUD_LEAST: f32 = 1e-4; // tau_V: a cloud's column that is not worth a place in the span's list
const VT_CLOUD_SHEAR: f32 = 0.4;  // clouds are younger than the eddies round them [assumed; 20 of 49 Myr when the disc's own was 2.4]. The anchor holds its turns: DUST_CLOUD_SHEAR in anchor.ts
// rel: offset from the origin in the system's axes.
fn vt_cloud_places(rel: vec3f, along: vec3f, z: f32, fp: vec2f, each: i32) -> f32 {
  gamer_depth = 1.2247449 * length(along) * f32(3 - 2 * each);
  var sum = 0.0;
  for (var i = -each; i <= each; i++) {
    let pair = dust_pair(dust_point(rel + f32(i) * 1.2247449 * along, z), fp);
    sum += pair.x / max(pair.y, 1e-3);
  }
  return sum / f32(1 + 2 * each);
}
fn vt_cloud_detail(rel: vec3f, along: vec3f, z: f32, fp: vec2f, mean: f32) -> f32 {
  if (mean <= VT_CLOUD_FAINT) { return 1.0; }
  let shear = u_dust_field.scale.z;
  u_dust_field.scale.z = shear * VT_CLOUD_SHEAR;
  dust_anchor_set = DUST_ANCHOR_SET;
  let thick = smoothstep(VT_CLOUD_THICK, 1.5 * VT_CLOUD_THICK, mean);
  var detail = 0.0;
  if (thick < 1.0) { detail = (1.0 - thick) * vt_cloud_places(rel, along, z, fp, 0); }
  if (thick > 0.0) { detail += thick * vt_cloud_places(rel, along, z, fp, 1); }
  u_dust_field.scale.z = shear;
  dust_anchor_set = 0u;
  gamer_depth = 0.0;
  return mix(1.0, detail, smoothstep(VT_CLOUD_FAINT, 2.0 * VT_CLOUD_FAINT, mean));
}

struct VtHeights { h: vec4f, dig: f32 }
fn vt_heights(pl: vec3f) -> VtHeights {
  let g = vt_tables[vt_sys_row + 13u];
  let u = log(max(length(pl.xy), 1e-9) / g.x) / g.y;
  let row = vt_gas_row(u, 0u);
  return VtHeights(vec4f(max(row.xyz, vec3f(1e-9)), g.w), vt_tables[vt_sys_row + 14u].x);
}

struct VtGasAndHeights { gd: VtGasDirect, hs: VtHeights }
fn vt_gas_direct_with_heights(sys: u32, pl: vec3f, fpl: f32) -> VtGasAndHeights {
  var g = VtGasDirect(vec4f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0);
  let r0 = vt_sys_row + VT_SYS_COMP;
  let nc = min(bitcast<u32>(vt_tables[r0 + 4u].w), VT_MAX_COMP);
  let g_sys = vt_tables[vt_sys_row + 13u];
  let levels = f32(vt_gas_levels() - 1u);
  let own = vt_tables[vt_sys_row + 14u];
  var hs = VtHeights(vec4f(1e-9, 1e-9, 1e-9, g_sys.w), own.x);
  var got_h = false;
  var hx = 1e30;
  var hy = 1e30;
  for (var c = 0u; c < nc; c++) {
    let cr = r0 + c * VT_COMP_ROWS_SYS;
    let q = mat4x3f(vt_tables[cr].xyz, vt_tables[cr + 1u].xyz, vt_tables[cr + 2u].xyz, vt_tables[cr + 3u].xyz) * vec4f(pl, 1.0);
    let info = bitcast<vec4u>(vt_tables[cr + 4u]);
    let geo = vt_tables[cr + 5u];
    let gb = info.z;
    let geom = vt_tables[gb];
    let r = max(length(q.xy), 1e-9);
    let u = log(r / geom.x) / geom.y;
    let row0 = vt_gas_block_row(gb, u, 0u);
    if (c == 0u && all(q.xy == pl.xy) && all(geom.xy == g_sys.xy)) {
      hs.h = vec4f(max(row0.xyz, vec3f(1e-9)), g_sys.w);
      got_h = true;
    }
    let turns = (atan2(q.y, q.x) - row0.w) / 6.283185307;
    let v = turns - floor(turns);
    let texel = r * max(geom.y / geom.z, 6.283185307 / geom.w);
    let lod = clamp(log2(max(fpl * geo.x, 1e-30) / texel), 0.0, levels);
    let map = vt_gas_sample(2u * info.x, u, v, lod);
    let aux = vt_gas_sample(2u * info.x + 1u, u, v, lod);
    let edge = clamp((1.0 - u) * geom.z, 0.0, 1.0) * geo.y;
    let rate = dot(vec3f(vt_tables[cr].z, vt_tables[cr + 1u].z, vt_tables[cr + 2u].z), vt_hint_dl) / geo.x;
    let inv_rate = 1.0 / max(abs(rate), 1e-30);
    hx = min(hx, abs((q.z - aux.x) / geo.x + rate * vt_ahead) * inv_rate);
    hy = min(hy, inv_rate);
    g.a += map * edge;
    g.clumped += aux.w * edge;
    g.young += aux.z * edge * geo.x * geo.x;
    g.dig += aux.y * edge * geo.x * geo.x;
    if ((info.y & 1u) != 0u) { g.d = (q.z - aux.x) / geo.x; }
  }
  if (!got_h) { hs = vt_heights(pl); }
  g.calm = VT_CALM * exp(-own.y * g.young);
  vt_hint = vec3f(hx, hy, min(hs.h.x, min(hs.h.y, hs.h.z)));
  return VtGasAndHeights(g, hs);
}

// ------------------------------------------------------------ bricks
// Every atlas read goes through these two (tests substitute CPU trilinear).
// i: 1 C1 (halo-only r16float).
fn vt_atlas(i: u32, uvw: vec3f) -> vec4f {
  return textureSampleLevel(t_c1, s_vt, uvw, 0.0);
}
fn vt_atlas_dims(i: u32) -> vec3u {
  return textureDimensions(t_c1);
}
// Texel coordinate of a local point in the brick named by `word`, whose box is `owner`'s.
fn vt_uvw(word: u32, owner: VtNode, pl: vec3f, dims: vec3u) -> vec3f {
  let slot = word & VT_SLOT_MASK;
  let sub = (word >> 20u) & 3u;
  let flat = (word & VT_FLAT) != 0u;
  let sd = dims / VT_STORED;
  let o = vec3u(slot % sd.x, (slot / sd.x) % sd.y, slot / (sd.x * sd.y)) * VT_STORED;
  let e = vt_edge(vt_node_level(owner));
  let u = clamp((pl - vec3f(owner.cell.xyz) * e) * (VT_INTERIOR / e), vec3f(0.0), vec3f(VT_INTERIOR));
  let z = select(u.z, 0.25 * u.z, flat) + f32(sub * VT_FLAT_STORED_Z);
  return (vec3f(o) + vec3f(1.0) + vec3f(u.xy, z)) / vec3f(dims);
}

// Nearest node at or above n that owns a resident dust brick (VT_NONE if none).
// A slot assigned but not resident is a content miss (gate 0).
fn vt_dust_owner(n0: u32) -> u32 {
  var n = n0;
  for (var i = 0; i < 24 && n != VT_NONE; i++) {
    let w = vt_nodes[n].dust;
    let slot = w & VT_SLOT_MASK;
    if (slot != VT_NO_SLOT) {
      if ((w & VT_RESIDENT) != 0u) { return n; }
      atomicAdd(&vt_stats.content_miss, 1u);
    }
    let up = vt_node_parent(vt_nodes[n]);
    n = select(up, VT_NONE, up == VT_NO_PARENT);
  }
  return VT_NONE;
}

fn vt_fetch_dust(n: u32, pl: vec3f) -> f32 {
  let o = vt_dust_owner(n);
  if (o == VT_NONE) { return 0.0; }
  return vt_read_page(vt_nodes[o], pl);
}

fn vt_read_page(node: VtNode, pl: vec3f) -> f32 {
  let uvw = vt_uvw(node.dust, node, pl, vt_atlas_dims(1u));
  // C1 is halo-only r16float (channel .x).
  return vt_atlas(1u, uvw).x * node.scale_dust;
}

// ------------------------------------------------------------ prims
fn vt_prim_range(n: u32) -> vec2u {
  let w = vt_nodes[n].prims;
  return vec2u(w & 0xFFFFFu, w >> 20u);
}

// Local Bubble cavity (local-ism.ts localCavity): multiplicative factor on every
// dust and gas channel, and the blend toward wall-scale detail near it.
// params: xyz centre in .centre; params = (in-plane semi-axis, north, south, shell width);
// params2 = (interior floor, detail wall, 0, 0). shell > 0: gas-bubble form.
// The solar layer of the prim that sets the blend (live clip.solar): amplitudes per
// phase (rows[0].xyz, rows[1].x), plane z (rows[1].y), sech^2 heights (rows[2].xyz).
struct VtCavity { f: f32, blend: f32, wall: f32, sol: vec4f, plane: f32, h: vec3f }
// Vertical profile of the circumgalactic dust (system row 15: y plane z, z scale
// height; dust-volume-deposit halo_density's exp(-|z|/.78)). C1.y stores the
// halo over this profile, so coarse bricks carry its vertical shape exactly.
fn vt_halo_profile(sys: u32, pl: vec3f) -> f32 {
  let r = vt_tables[vt_systems[sys].tables.x + 15u];
  if (r.z <= 0.0) { return 1.0; }
  return exp(-abs(pl.z - r.y) / r.z);
}

// The halo's ellipsoid (system row 15: x in-plane semi-axis about the local
// origin, y centre z, w vertical semi-axis; x = 0: no bound), applied
// analytically: the bricks hold the halo unbounded, so its edge is never
// resampled by coarse texels. The dust fades out towards it as 1 - q^6 (q: share of the way from the middle), or a lens of light
// with a sharp rim stands round an edge-on disc. w below 0: cut hard there, as before.
fn vt_halo_inside(sys: u32, pl: vec3f) -> f32 {
  let r = vt_tables[vt_systems[sys].tables.x + 15u];
  if (r.x <= 0.0) { return 1.0; }
  let q = vec3f(pl.xy / r.x, (pl.z - r.y) / max(abs(r.w), 1e-6));
  let s = dot(q, q);
  return select(0.0, select(1.0 - s * s * s, 1.0, r.w < 0.0), s < 1.0);
}
// Mean of vt_halo_inside over the part [ta, tb] of a chord (vt_halo_chord) of the ray's direction d: exact, by four points.
fn vt_halo_fade(sys: u32, d: vec3f, chord: vec2f, ta: f32, tb: f32) -> f32 {
  let r = vt_tables[vt_systems[sys].tables.x + 15u];
  if (r.x <= 0.0 || r.w < 0.0) { return 1.0; }
  let half = max(0.5 * (chord.y - chord.x), 1e-30);
  let rd = d * vec3f(1.0 / r.x, 1.0 / r.x, 1.0 / max(r.w, 1e-6)) * half;
  // q^2 at the share u of the way from the chord's middle to its end: 1 there.
  let deep = min(dot(rd, rd), 1.0);
  let mid = (0.5 * (ta + tb) - 0.5 * (chord.x + chord.y)) / half;
  let u = mid + 0.5 * (tb - ta) / half * vec4f(-0.8611363116, -0.3399810436, 0.3399810436, 0.8611363116);
  let s = clamp(1.0 - deep * (1.0 - u * u), vec4f(0.0), vec4f(1.0));
  return dot(1.0 - s * s * s, vec4f(0.1739274226, 0.3260725774, 0.3260725774, 0.1739274226));
}
// Parameter interval [a, b] of the local ray o + d t inside the halo ellipsoid (b <= a: none).
fn vt_halo_chord(sys: u32, o: vec3f, d: vec3f) -> vec2f {
  let r = vt_tables[vt_systems[sys].tables.x + 15u];
  if (r.x <= 0.0) { return vec2f(-1e30, 1e30); }
  let s = vec3f(1.0 / r.x, 1.0 / r.x, 1.0 / max(abs(r.w), 1e-6));
  let ro = (o - vec3f(0.0, 0.0, r.y)) * s;
  let rd = d * s;
  let aa = max(dot(rd, rd), 1e-30);
  let bb = dot(ro, rd);
  let disc = bb * bb - aa * (dot(ro, ro) - 1.0);
  if (disc <= 0.0) { return vec2f(1.0, 0.0); }
  let root = sqrt(disc);
  return vec2f((-bb - root) / aa, (-bb + root) / aa);
}

// Per-phase density of the solar layer's share at local z (lifted: the system's height hw).
fn vt_solar_layer(cav: VtCavity, z: f32, hw: f32) -> vec4f {
  let d = z - cav.plane;
  let h = max(cav.h, vec3f(1e-6));   // a cavity without a layer has zero rows
  return cav.blend * cav.sol * vec4f(vt_sech2(d, h.x), vt_sech2(d, h.y), vt_sech2(d, h.z), vt_expp(d, max(hw, 1e-6)));
}

fn vt_cavity(n: u32, pl: vec3f) -> VtCavity {
  var r = VtCavity(1.0, 0.0, 1e20, vec4f(0.0), 0.0, vec3f(1.0));
  let pr = vt_prim_range(n);
  for (var i = 0u; i < pr.y; i++) {
    let q = vt_prims_buf[pr.x + i];
    // The builder lists a node's cavities first.
    if ((q.kind_flags & 0xFFu) != VT_PRIM_CAVITY) { break; }
    let d = pl - q.centre;
    let a = q.params.x;
    var f = 1.0;
    if (q.params.w > 0.0) {
      let rr = length(vec2f(length(d.xy) / a, d.z / select(q.params.z, q.params.y, d.z > 0.0)));
      if (rr == 0.0) { f = 0.0; } else {
        let off = length(d) * (1.0 - 1.0 / rr);
        let hw = 0.5 * q.params.w;
        f = smoothstep(-hw, hw, off);
      }
    } else {
      let s = sqrt(dot(d.xy, d.xy) / (a * a) + d.z * d.z / (q.params.y * q.params.y));
      f = mix(q.params2.x, 1.0, smoothstep(0.8, 1.2, s));
    }
    r.f *= f;
    let b = 1.0 - smoothstep(a, 2.0 * a, length(d.xy));
    if (b > r.blend) { r.blend = b; r.wall = q.params2.y; r.sol = vec4f(q.rows[0], q.rows[1].x); r.plane = q.rows[1].y; r.h = q.rows[2]; }
  }
  return r;
}

// ------------------------------------------------------------ cursor
fn vt_begin(ray: VtRay) -> VtCursor {
  var c: VtCursor;
  c.ray = ray;
  c.t = ray.t0;
  c.n_inst = 0u;
  c.reach = 0.0;
  let ns = vt_frame.epoch.z;
  for (var s = 0u; s < ns; s++) {
    let tt = vt_slab(s, ray.o, ray.d);
    let a = max(tt.x, ray.t0);
    let b = min(tt.y, ray.t1);
    if (!(b > a)) { continue; }
    if (c.n_inst == 4u) { atomicAdd(&vt_stats.overlap_drop, 1u); continue; }
    // Insert by entry t.
    var j = c.n_inst;
    while (j > 0u) {
      if (!(c.t_in[j - 1u] > a)) { break; }
      c.inst[j] = c.inst[j - 1u]; c.t_in[j] = c.t_in[j - 1u]; c.t_out[j] = c.t_out[j - 1u];
      j -= 1u;
    }
    c.inst[j] = s; c.t_in[j] = a; c.t_out[j] = b;
    c.n_inst += 1u;
    c.reach = max(c.reach, length(vt_to_local(s, ray.o)) / max(length(vt_dir_to_local(s, ray.d)), 1e-30));
  }
  for (var k = 0u; k < 4u; k++) { c.node[k] = VT_NONE; c.t_exit[k] = -1e30; }
  return c;
}

// Past a node face by more than the rounding of the local point o + d t,
// which scales with |o| as well as t (else a face can yield a sliver span
// in the neighbour).
fn vt_nudge(t: f32, reach: f32) -> f32 { return max((abs(t) + reach) * 4e-6, 1e-9); }

// Next span front to back over every overlapping system. Empty nodes are
// skipped unless see_empty. n = 0 only past the last system.
fn vt_next(c: ptr<function, VtCursor>, see_empty: bool) -> VtSpan {
  var span: VtSpan;
  for (var it = 0; it < 256; it++) {
    let t = (*c).t + 0.0;  // a value, not a reference (the test interpreter aliases lets)
    span.t0 = t;
    span.n = 0u;
    if (t >= (*c).ray.t1) { span.t1 = (*c).ray.t1; return span; }
    var t1 = (*c).ray.t1;
    var any_ahead = false;
    var all_empty = true;
    let tq = t + vt_nudge(t, (*c).reach);
    let fp = (*c).ray.fp0 + (*c).ray.fp_rate * tq;
    for (var k = 0u; k < (*c).n_inst; k++) {
      if ((*c).t_out[k] <= t) { continue; }
      any_ahead = true;
      if ((*c).t_in[k] > t) { t1 = min(t1, (*c).t_in[k]); continue; }
      let sys = (*c).inst[k];
      let ol = vt_to_local(sys, (*c).ray.o);
      let dl = vt_dir_to_local(sys, (*c).ray.d);
      if ((*c).node[k] == VT_NONE || t >= (*c).t_exit[k]) {
        let lev = i32(floor(vt_level(fp * vt_local_per_world(sys), sys)));
        let at = vt_enter(sys, (*c).node[k], ol, dl, tq, lev);
        let n = at.node;
        (*c).node[k] = n;
        if (n == VT_NONE) {
          // Inside the AABB but outside the root grid: step a root cell.
          (*c).t_exit[k] = min((*c).t_out[k], tq + vt_edge(vt_systems[sys].root_lo.w) / max(length(dl), 1e-30));
        } else {
          (*c).t_exit[k] = min(at.t_exit, (*c).t_out[k]);
        }
      }
      t1 = min(t1, (*c).t_exit[k]);
      let n = (*c).node[k];
      if (n == VT_NONE) { continue; }
      if (span.n == VT_MAX_OVERLAP) { atomicAdd(&vt_stats.overlap_drop, 1u); continue; }
      span.sys[span.n] = sys;
      span.node[span.n] = n;
      span.n += 1u;
      if ((vt_nodes[n].dust & VT_EMPTY) == 0u || vt_nodes[n].prims != 0u) { all_empty = false; }
    }
    span.t1 = max(t1, tq);
    (*c).t = span.t1;
    if (!any_ahead) { span.n = 0u; span.t1 = (*c).ray.t1; (*c).t = span.t1; return span; }
    if (span.n == 0u || (all_empty && !see_empty)) { continue; }
    let lw = vt_local_per_world(span.sys[0]);
    let n0 = vt_nodes[span.node[0]];
    let kb = unpack2x16float(n0.kappa);
    let cv = unpack2x16float(n0.curv);
    span.kappa_min = kb.x * lw;
    span.kappa_max = kb.y * lw;
    span.emis_max = unpack2x16float(n0.emis).x;
    span.step_dust = cv.x / lw;
    span.step_star = cv.y / lw;
    span.level = vt_level(fp * lw, span.sys[0]);
    span.prims = vt_prim_range(span.node[0]);
    if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.spans, 1u); }
    return span;
  }
  span.t1 = (*c).t;
  return span;
}

// The spans of one ray, one after another. The walk ends for certain, also where a place on the ray is not a number, which is
// never past the end: vt_next then finds nothing in its 256 tries, again and again. A ray that is cut is counted
// (tools/ray-walk.js: which rows do that).
const VT_MAX_SPANS: u32 = 4096u;
const VT_MAX_IDLE: u32 = 16u;
struct VtWalk { spans: u32, idle: u32, done: bool }
fn vt_walk(c: ptr<function, VtCursor>, w: ptr<function, VtWalk>) -> VtSpan {
  var span: VtSpan;
  while ((*w).spans < VT_MAX_SPANS && (*w).idle < VT_MAX_IDLE) {
    span = vt_next(c, false);
    if (span.n > 0u) { (*w).spans += 1u; } else { (*w).idle += 1u; }
    if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicMax(&vt_stats.most_spans, (*w).spans); atomicMax(&vt_stats.most_idle, (*w).idle); }
    if (span.n > 0u) { return span; }
    if (span.t1 >= (*c).ray.t1) { (*w).done = true; return span; }
  }
  atomicAdd(&vt_stats.walk_cut, 1u);
  (*w).done = true;
  return span;
}

// Neutral hydrogen over dust optical depth in cold and warm HI, relative to
// 1 / 4.88e-22 cm^2 (gas-maps.ts hydrogenPerDust): the gas-to-dust ratio by
// radius of the primary disc. Read only when VT_HI is set (the 21 cm line).
fn vt_hi_gain(pl: vec3f) -> vec2f {
  let cr = vt_sys_row + VT_SYS_COMP;
  let q = mat4x3f(vt_tables[cr].xyz, vt_tables[cr + 1u].xyz, vt_tables[cr + 2u].xyz, vt_tables[cr + 3u].xyz) * vec4f(pl, 1.0);
  let gb = bitcast<vec4u>(vt_tables[cr + 4u]).z;
  let u = log(max(length(q.xy), 1e-9) / vt_tables[gb].x) / vt_tables[gb].y;
  let x = clamp(u * f32(VT_GAS_TABLE) - 0.5, 0.0, f32(VT_GAS_TABLE - 1));
  let i = min(u32(floor(x)), u32(VT_GAS_TABLE - 2));
  let r = gb + VT_GAS_HI;
  let v = mix(vt_tables[r + i / 4u][i % 4u], vt_tables[r + (i + 1u) / 4u][(i + 1u) % 4u], x - f32(i));
  return vec2f(v, v * vt_tables[r - 1u].z);
}

// Lean march-only sampler helpers (Item 6: avoids carrying 36-float VtPhys,
// 20-word VtSpan, 16-word VtNode, and 80-word VtPrimHits across the inner loop).
// neb: H II and diffuse ionised profiles, and neutral hydrogen (as dust depth per world unit times vt_hi_gain).
// The part of a cloud's Gaussian column ahead of the ray's start, so a cloud thins out as the camera
// passes through it. x: start less closest approach, in the cloud's sigmas along the ray.
fn vt_cloud_ahead(x: f32) -> f32 { return 0.5 - vt_gauss_cdf(x, 1.0); }

// Clumping of ionised gas: its light goes as phi^0.4 over that power's mean at footprint fp pc (measured on the
// field, within 3%). ln n_e then has an rms of 0.45, as measured in H II regions and the warm layer (0.4-0.7,
// Berkhuijsen & Fletcher 2008 [recalled]); the field's own 2.2 is that of cold, Mach 5-10 gas.
// Where the field is not drawn, or only partly (vt_drawn), its light is the mean: 1.
var<private> vt_drawn: vec2f = vec2f(1.0, 0.0); // the field last read, and the share of it that is drawn
fn vt_ion_clumps(fp: f32) -> f32 {
  if (vt_drawn.y <= 0.0) { return 1.0; }
  return mix(1.0, pow(max(vt_drawn.x, 1e-6), 0.4) / (0.55 + 0.45 * fp / (fp + 12.0)), vt_drawn.y);
}
// Smooth line light per local volume: regions too small to draw, and the diffuse layer lit by what leaks from the others.
var<private> vt_wisp: f32 = 1.0;
fn vt_glowing(gd: VtGasDirect, d: f32, h: f32, hd: f32, fpl: f32) -> vec2f {
  vt_wisp = vt_ion_clumps(1000.0 * fpl / max(hd, 1e-9));
  return vec2f(gd.young * vt_gauss(d, h), gd.dig * vt_expp(d, hd)) * vt_wisp;
}

struct VtMarchSample { kd: f32, neb: vec3f }
struct VtPageCache {
  lo: vec3f,
  inv_e: f32,
  base: vec3f,
  scale: f32,
  step: vec3f,   // lo is an offset from the origin
  level_ok: i32, // vt_node_level(page), or 0x7FFFFFFF if direct fast path disabled
}
struct VtMarchHit { t: f32, val: f32, hi: f32 } // a cloud's column (tau_V) and its neutral hydrogen (as neb.z of a sample, times path), at closest approach
// A cluster's light along the ray: a Gaussian of column val centred on t, with
// inverse width rate. at = the share of it already passed (vt_gauss_cdf).
// The dust round a compact H II region glows with it, over a wider chord
// (dv_region_glow): amp = its column of light, side = distance of the ray from
// the centre and half = half its chord, in the region's sigmas (0: none),
// inv = the edge's own term, near = 1 / (4 pi sigma^2), heat = power its dust absorbs
// per unit depth there, begin = where the last call ended.
struct VtMarchGlow { t: f32, rate: f32, val: f32, tag: u32, at: f32, begin: f32, amp: f32, side: f32, half: f32, inv: f32, near: f32, heat: f32 }
// Tags of a region's glow besides the catalogue's: its line light from afar, and its cluster's unresolved
// stars, a Gaussian of sigma 1 pc (young clusters are 1-3 pc across, Portegies Zwart+2010).
const VT_GLOW_HII: u32 = 0x80000000u; // plus the region's first row
const VT_GLOW_SUM: u32 = 0xC0000000u; // plus the record that holds regions' summed light (prims.ts regionSums)
const VT_GLOW_YOUNG: u32 = 0xFFFFFFFDu;
const VT_YOUNG_PC: f32 = 1.0;
// Past this many of a kind the light goes to the nearest one held.
const VT_SHARED: u32 = 5u;
// Light of nebulae, laid out the same way. val: high ions, hydrogen, [N II], [S II] with [O I]; young: stars (l_nebula, l_rim).
struct VtNebGlow { val: vec4f, t: f32, rate: f32, young: f32, at: f32 }
const VT_NEBS: u32 = 8u;
struct VtMarchHits { n: u32, hit: array<VtMarchHit, 16>, glows: u32, glow: array<VtMarchGlow, 16>, nebs: u32, neb: array<VtNebGlow, 8> }
// Light on this ray round ts, over a width of 1 / rate. A full list gives it to the nearest entry: none is lost.
fn vt_neb_put(hits: ptr<function, VtMarchHits>, s: VtSpan, ts: f32, rate: f32, val: vec4f, young: f32) {
  let n = (*hits).nebs;
  if (n < VT_NEBS) {
    (*hits).neb[n] = VtNebGlow(val, ts, rate, young, vt_gauss_cdf(s.t0 - ts, 1.0 / rate));
    (*hits).nebs = n + 1u;
    return;
  }
  var at = 0u;
  for (var j = 1u; j < n; j++) { if (abs((*hits).neb[j].t - ts) < abs((*hits).neb[at].t - ts)) { at = j; } }
  (*hits).neb[at].val += val;
  (*hits).neb[at].young += young;
}
// A Gaussian of columns val and young (1e6 Lsun r) and squared width s2 (local units), dd off the ray at ts.
fn vt_neb_add(hits: ptr<function, VtMarchHits>, s: VtSpan, ts: f32, dd: f32, s2: f32, speed: f32, val: vec4f, young: f32) {
  if (dd > 30.0 * s2) { return; }
  let rate = speed / sqrt(s2);
  let reach = sqrt(30.0 - dd / s2) / rate;
  if (ts + reach <= s.t0 || ts - reach >= s.t1) { return; }
  let f = exp(-0.5 * dd / s2) / (6.283185307 * s2);
  vt_neb_put(hits, s, ts, rate, f * val, f * young);
}

fn vt_make_page_cache(sys: u32, page: VtNode) -> VtPageCache {
  let w = page.dust;
  let slot = w & VT_SLOT_MASK;
  let direct_ok = page.child == 0u && (w & VT_RESIDENT) != 0u && slot != VT_NO_SLOT;
  if (!direct_ok) {
    return VtPageCache(vec3f(0.0), 0.0, vec3f(0.0), 0.0, vec3f(0.0), 0x7FFFFFFF);
  }
  let lev = vt_node_level(page);
  let e = vt_edge(lev);
  let dims = vt_atlas_dims(1u);
  let sd = dims / VT_STORED;
  let o = vec3u(slot % sd.x, (slot / sd.x) % sd.y, slot / (sd.x * sd.y)) * VT_STORED;
  let sub = (w >> 20u) & 3u;
  let flat = (w & VT_FLAT) != 0u;
  let inv_dims = 1.0 / vec3f(dims);
  let base = (vec3f(o) + vec3f(1.0, 1.0, 1.0 + f32(sub * VT_FLAT_STORED_Z))) * inv_dims;
  let step = vec3f(VT_INTERIOR, VT_INTERIOR, select(VT_INTERIOR, 0.25 * VT_INTERIOR, flat)) * inv_dims;
  return VtPageCache(vt_box_rel(sys, page), 1.0 / e, base, page.scale_dust, step, lev);
}

// dust-volume-march.wgsl turns the sampler's bound into a step by DV_STEP_V; a cloud's own limit is already one.
const DV_STEP_GK: f32 = 0.35;
// The field value vt_sample_march last used.
var<private> vt_phi: f32 = 1.0;
// ... its mean over hii_fp (local units) where that is wider, and the footprint it was read at.
var<private> vt_phi_wide: f32 = 1.0;
// ... and dust_lag of the two.
var<private> vt_lag: f32 = 0.0;
var<private> vt_phi_fp: f32 = 0.0;
var<private> hii_fp: f32 = 0.0;
// Finest detail the march can follow near a front (local units; 0 away from one).
var<private> hii_fine: f32 = 0.0;

// A Gaussian of column val (1e6 Lsun r) and squared width s2 (local units), dd off the ray at ts.
fn vt_glow_add(hits: ptr<function, VtMarchHits>, s: VtSpan, ts: f32, dd: f32, s2: f32, speed: f32, val: f32, tag: u32) {
  if (val <= 0.0 || dd > 30.0 * s2) { return; }
  let rate = speed / sqrt(s2);
  let reach = sqrt(30.0 - dd / s2) / rate;
  if (ts + reach <= s.t0 || ts - reach >= s.t1) { return; }
  let v = val * exp(-0.5 * dd / s2) / (6.283185307 * s2);
  var at = 0u;
  var count = 0u;
  var best = 1e30;
  for (var j = 0u; j < (*hits).glows; j++) {
    let held = (*hits).glow[j].tag;
    if (held != tag && (min(held, tag) < VT_GLOW_HII || max(held, tag) == VT_GLOW_YOUNG)) { continue; }
    count += 1u;
    let gap = abs((*hits).glow[j].t - ts);
    if (gap < best) { best = gap; at = j; }
  }
  if (count > 0u && (count >= VT_SHARED || (*hits).glows >= 16u)) { (*hits).glow[at].val += v; return; }
  if ((*hits).glows >= 16u) { return; }
  (*hits).glow[(*hits).glows] = VtMarchGlow(ts, rate, v, tag, vt_gauss_cdf(s.t0 - ts, 1.0 / rate), s.t0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0);
  (*hits).glows += 1u;
}
// A cloud's column (tau_V) and its neutral hydrogen, in order along the ray.
fn vt_hit_add(hits: ptr<function, VtMarchHits>, at: f32, col: f32, hydrogen: f32) {
  if ((*hits).n >= 16u) {
    // A full list: the nearest screen takes this cloud's gas too, so none is lost. Between two neighbours the order holds.
    var near = 0u;
    for (var h = 1u; h < 16u; h++) { if (abs((*hits).hit[h].t - at) < abs((*hits).hit[near].t - at)) { near = h; } }
    let had = (*hits).hit[near];
    let sum = had.val + col;
    (*hits).hit[near] = VtMarchHit(mix(had.t, at, col / max(sum, 1e-30)), sum, had.hi + hydrogen);
    return;
  }
  var j = (*hits).n;
  while (j > 0u) {
    if (!((*hits).hit[j - 1u].t > at)) { break; }
    (*hits).hit[j] = (*hits).hit[j - 1u];
    j -= 1u;
  }
  (*hits).hit[j] = VtMarchHit(at, col, hydrogen);
  (*hits).n += 1u;
}
// An H II region: its cluster's stars, and from afar its complex's cloud and its lines, a Gaussian of a uniform ball's
// rms width. Neither is narrower than the pixel.
fn vt_hii_glow(hits: ptr<function, VtMarchHits>, s: VtSpan, sys: u32, q: VtPrim, at_prim: u32, oc: vec3f, dl: vec3f, ray: VtRay, lw: f32) {
  let seat = vt_hii_seat(q);
  if (seat.row == 0u) { vt_sum_glow(hits, s, q.params2, q.rows[1].y, at_prim, oc, dl, ray, lw); return; }
  let row = seat.row;
  let g = vt_tables[row];
  let vv = max(dot(dl, dl), 1e-30);
  let ts = -dot(oc, dl) / vv;
  let near = oc + ts * dl;
  let dd = dot(near, near);
  let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
  let soft = 0.25 * fp * fp;
  let core = VT_YOUNG_PC / q.params.y;
  let speed = sqrt(vv);
  vt_glow_add(hits, s, ts, dd, core * core + soft, speed, vt_tables[row + 3u].w * vt_tables[row + 1u].w * lw * lw, VT_GLOW_YOUNG);
  let rl = g.x / q.params.y;
  let cell = vt_tables[row + 1u];
  let show = seat.share * select(0.0, 1.0, cell.z > 0.0) * smoothstep(3.0, 6.0, rl / max(fp, 1e-30));
  // What its map found gives way to its summed light as the region gives up its rows.
  let body = mix(vec2f(q.params2.x, q.params2.w), vec2f(0.2 * rl * rl, vt_tables[row + 3u].z * g.y * g.z), seat.share);
  vt_glow_add(hits, s, ts, dd, body.x + soft, speed, (1.0 - show) * body.y * lw * lw, VT_GLOW_HII + row);
  let cloud = vt_tables[row + 5u];
  if (cloud.x <= 0.0 || show >= 1.0) { return; }
  let giant = vt_tables[row + 4u] / q.params.y;
  let og = oc - giant.xyz;
  let tg = -dot(og, dl) / vv;
  if (tg < s.t0 || tg >= s.t1) { return; }
  let ng = og + tg * dl;
  let wide2 = giant.w * giant.w + soft;
  let x = 0.5 * dot(ng, ng) / wide2;
  if (x > 8.0) { return; }
  // The field over the cloud, as up close, at a footprint that stands for its mean along the way through.
  let phi = vt_dust_field(vt_sys_row, dust_point(vt_dir_to_local(sys, ray.o) + tg * dl, q.params.w), max(fp, 0.1 * giant.w)).x;
  vt_hit_add(hits, tg, (1.0 - show) * cloud.z * giant.w * giant.w / wide2 * exp(-x) * phi, 0.0);
}

// Regions a node cannot tell apart: their stars and their lines, each a Gaussian as wide as they are spread.
// sum: squared widths of lines and of stars, -, hydrogen light.
fn vt_sum_glow(hits: ptr<function, VtMarchHits>, s: VtSpan, sum: vec4f, stars: f32, at: u32, oc: vec3f, dl: vec3f, ray: VtRay, lw: f32) {
  let vv = max(dot(dl, dl), 1e-30);
  let ts = -dot(oc, dl) / vv;
  let near = oc + ts * dl;
  let dd = dot(near, near);
  let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
  let soft = 0.25 * fp * fp;
  vt_glow_add(hits, s, ts, dd, sum.y + soft, sqrt(vv), stars * lw * lw, VT_GLOW_YOUNG);
  vt_glow_add(hits, s, ts, dd, sum.x + soft, sqrt(vv), sum.w * lw * lw, VT_GLOW_SUM + at);
}

// A cluster under a texel would be hit by one ray and missed by the next: it is widened by half a footprint (its
// distance squared times this) and dimmed as much, so its light is the same.
fn vt_glow_soft(m: mat3x3f, fp: f32) -> f32 {
  return 1.0 / (1.0 + 0.25 / 3.0 * fp * fp * (dot(m[0], m[0]) + dot(m[1], m[1]) + dot(m[2], m[2])));
}
// The ray's origin from a prim's centre. The camera origin and the centre are both known in two parts (host.ts writeOrigin,
// prims.ts fineCentre), and the ray starts near the origin, so nothing is lost beside a galaxy's size.
fn vt_from_centre(sys: u32, ray_o: vec3f, q: VtPrim) -> vec3f {
  let at = VT_FRAME_PLACES + 2u * sys;
  return (vt_tables[at].xyz - q.centre) + (vt_tables[at + 1u].xyz - q.rows[0]) + vt_dir_to_local(sys, ray_o);
}
// Whether t0..t1 of a ray passes by all that a box holds (prims.ts boxed): params.x prims after it, params.yzw its half widths. The box
// leaves out the blur of a pixel, which is that of its far end here: 2.75 pixels (30 squared widths of a quarter each). The slab is met
// from the point nearest the box's middle, where the numbers are small.
fn vt_box_missed(q: VtPrim, oc: vec3f, dl: vec3f, t0: f32, t1: f32, fp0: f32, fp_rate: f32, lw: f32) -> bool {
  let vv = max(dot(dl, dl), 1e-30);
  let ts = -dot(oc, dl) / vv;
  let half = q.params.yzw;
  let end = max(ts, 0.0) + length(half) / sqrt(vv);
  let room = half + 2.75 * (fp0 + fp_rate * end) * lw + 5e-7 * length(oc);
  let near = oc + ts * dl;
  let step = select(vec3f(1.0), dl, abs(dl) > vec3f(1e-20));
  let a = select((-room - near) / step, vec3f(-1e30), abs(dl) <= vec3f(1e-20));
  let b = select((room - near) / step, vec3f(1e30), abs(dl) <= vec3f(1e-20));
  let lo = min(a, b);
  let hi = max(a, b);
  let t_in = max(max(lo.x, lo.y), max(lo.z, t0 - ts));
  let t_out = min(min(hi.x, hi.y), min(hi.z, t1 - ts));
  // A ray along a face of the box, or beside it.
  let beside = any((abs(dl) <= vec3f(1e-20)) & (abs(near) > room));
  return beside || t_in > t_out;
}
// The span's clouds (t-ordered) and the clusters whose light it crosses.
fn vt_prims_march(s: VtSpan, ray: VtRay, hits: ptr<function, VtMarchHits>) {
  (*hits).n = 0u;
  (*hits).glows = 0u;
  (*hits).nebs = 0u;
  for (var k = 0u; k < s.n; k++) {
    let pr = vt_prim_range(s.node[k]);
    if (pr.y == 0u) { continue; }
    let sys = s.sys[k];
    vt_load(sys);
    let lw = vt_local_per_world(sys);
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    for (var i = 0u; i < pr.y; i++) {
      let q = vt_prims_buf[pr.x + i];
      let kind = q.kind_flags & 0xFFu;
      if (kind == VT_PRIM_BOX) {
        if (vt_box_missed(q, vt_from_centre(sys, ray.o, q), dl, s.t0, s.t1, ray.fp0, ray.fp_rate, lw)) { i += u32(q.params.x); }
        continue;
      }
      if (kind == VT_PRIM_HII) {
        vt_hii_glow(hits, s, sys, q, pr.x + i, ol - q.centre, dl, ray, lw);
        continue;
      }
      if (kind == VT_PRIM_SUM) {
        vt_sum_glow(hits, s, q.params, q.rows[1].y, pr.x + i, ol - q.centre, dl, ray, lw);
        continue;
      }
      if (kind == VT_PRIM_PN) { pn_glow(hits, s, q, vt_from_centre(sys, ray.o, q), dl, ray, lw); continue; }
      if (kind == VT_PRIM_SHELL) { rm_shell(hits, s, q, vt_from_centre(sys, ray.o, q), dl, ray, lw); continue; }
      if (kind != VT_PRIM_CLOUD && kind != VT_PRIM_CLUSTER) { continue; }
      let m = q.rows;
      let oc = ol - q.centre;
      let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
      let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
      let vv = max(dot(v, v), 1e-30);
      let ts = -dot(u0, v) / vv;
      let wq = u0 + ts * v;
      let soft = select(1.0, vt_glow_soft(m, (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw), kind == VT_PRIM_CLUSTER);
      let side2 = dot(wq, wq);
      let qq = side2 * soft;
      if (qq > 30.0) { continue; }
      if (kind == VT_PRIM_CLUSTER) {
        // Large complexes span many nodes and can surround the camera: each
        // span takes the part of the chord inside it.
        let rate = sqrt(vv);
        let reach = sqrt(30.0 - qq) / rate;
        if (ts + reach <= s.t0 || ts - reach >= s.t1 || (*hits).glows >= 16u) { continue; }
        let g = lw * lw * pow(abs(determinant(m)), 0.6666666667) / 12.566370614;   // 1 / (4 pi sigma^2), world units
        let end = q.params2.y;
        (*hits).glow[(*hits).glows] = VtMarchGlow(ts, rate,
          q.params.x * soft * length(dl) * exp(-0.5 * qq) / rate * lw * lw, u32(q.params.y), vt_gauss_cdf(s.t0 - ts, 1.0 / rate),
          s.t0, q.params.z * length(dl) / rate, sqrt(side2 + 1.0), sqrt(max(end - side2, 0.0)), 1.0 / (end + 1.0), g, q.params.w * g);
        (*hits).glows += 1u;
        continue;
      }
      let at = max(ts, ray.t0);
      if (at < s.t0 || at >= s.t1) { continue; }
      let mean = q.params.x * length(dl) * exp(-0.5 * qq) / sqrt(vv) * vt_cloud_ahead((ray.t0 - ts) * sqrt(vv));
      if (mean < VT_CLOUD_LEAST) { continue; }
      let pl = ol + at * dl;
      let s_big = 1.0 / sqrt(min(dot(m[0], m[0]), min(dot(m[1], m[1]), dot(m[2], m[2]))));
      let fp = (ray.fp0 + ray.fp_rate * max(at, 0.0)) * lw;
      let fine = max(fp, 0.02 * s_big);
      let coarse = max(fine, min(2.0 * s_big, q.params.y));
      let col = mean * vt_cloud_detail(vt_dir_to_local(sys, ray.o) + at * dl, dl / sqrt(vv), q.centre.z, vec2f(fine, coarse), mean);
      var hydrogen = 0.0;
      if (q.params.z > 0.0 && vt_tables[1].y > 0.0) { hydrogen = col * q.params.z * vt_hi_gain(pl).x; }
      vt_hit_add(hits, at, col, hydrogen);
    }
  }
}

// Calm share of warm gas: the part that takes the large eddies only (350 to 44 pc), not
// their fine filaments.
// It is hot enough to keep the contrast of a slow turbulence (gas-maps.ts CALM),
// until bubbles of hot gas break it up where stars form (VtGasDirect.calm). The
// cold phases, molecular gas in or out of clouds too, take all of the noise.
// 0: that was the setting of the two-sum noise (0.81). The one-sum noise was chosen with warm gas taking all of it; the estimate is not
// disproved, and the two have not been compared on this noise.
const VT_CALM: f32 = 0.0;
// The noise for H2 outside clouds, cold HI, warm HI and lifted gas.
// phi: vt_dust_field's pair.
// The noise of the last sample's disc dust, for the shade it lies in (dv_step_light).
var<private> vt_strand: f32 = 1.0;
// The last sample's dust a unit length as it would be without the noise: how finely the next step is read (dv_reads).
var<private> vt_smooth: f32 = 0.0;
fn vt_phase_phi(phi: vec2f, calm: f32) -> vec4f { vt_strand = phi.x; return vec4f(phi.x, phi.x, mix(phi.x, phi.y, calm), phi.x); }

// Share of the density noise the march's samplers keep (1 all, 0 its mean).
var<private> vt_noise: f32 = 1.0;

// Single-footprint GAMER field reading directly from vt_tables[sys_row] without
// keeping the 32-float u_dust_field struct in per-thread private registers.
// Uses the exact same dust_place, gamer_resolve, dust_octave, gamer_ln_phi physics.
// rel: offset from the origin in the system's axes (sys_row is vt_sys_row). x: all bands, y: the first band alone (dust_pair).
fn vt_dust_field(sys_row: u32, rel: vec3f, footprint: f32) -> vec2f { return vt_dust_drawn(sys_row, rel, footprint, rel, 0.0, 1.0); }
// dust_pair_drawn for one footprint.
fn vt_dust_drawn(sys_row: u32, rel: vec3f, footprint: f32, now: vec3f, inner: f32, stretch: f32) -> vec2f {
  let shape = vt_tables[sys_row + 1u];
  if (shape.x == 0.0) { return vec2f(1.0); }
  let scale = vt_tables[sys_row];
  let gamer_y = vt_tables[sys_row + 7u].y;
  let p = dust_place(rel, scale);
  let fp = max(footprint, 0.0);
  var here = GamerHere(p.q.xyz, inner, stretch);
  if (inner > 0.0) { here.at = dust_place(now, scale).q.xyz; }
  var ln = 0.0;
  var large = 0.0;
  for (var b = 0u; b < 4u; b++) {
    let freq = dust_anchor(DUST_ANCHOR_FREQ + b);
    if (gamer_gone(fp * p.q.w * freq.x * min(1.0, stretch), scale.y)) { break; }
    let amp_b = vt_tables[sys_row + 3u + b];
    var sum = 0.0;
    var unresolved = 0.0;
    var driven = 0.0;
    var resolved = false;
    for (var j = 0u; j < 4u; j++) {
      let ak = amp_b[j] * gamer_drive(b, p.r, shape.zw, freq[j] * scale.x);
      let span = p.q.w * freq[j];
      let came = gamer_came(here, span);
      let w = gamer_resolve(fp * span * mix(1.0, stretch, came));
      driven += ak * ak;
      unresolved += (1.0 - w * w) * ak * ak;
      if (w > 0.0) {
        resolved = true;
        sum += w * ak * gamer_eddy(4u * b + j, p.q.xyz, here, came, freq[j]);
      }
    }
    if (!resolved) { if (inner > 0.0) { continue; } break; }
    ln += gamer_ln_phi(gamer_unit(sum, unresolved, driven, gamer_y), b);
    if (b == 0u) { large = ln; }
  }
  return exp(vec2f(ln, large));
}

// Single-system prim-free dense march sample: exact same physics as vt_sample_dense
// for s_n == 1 without the loop or vec4u sys/node arrays.
fn vt_sample_dense1(sys: u32, snode: u32, p: vec3f, fp: f32, mask: u32, pc: VtPageCache) -> VtMarchSample {
  vt_sys_row = vt_systems[sys].tables.x;
  let lw = vt_local_per_world(sys);
  vt_hint_dl = vt_dir_to_local(sys, world_direction);
  let at = vt_dir_to_local(sys, p);
  let pl = at + vt_origin(sys);
  let fpl = max(fp, vt_frame.pix.y) * lw;
  let lev = vt_level(fpl, sys);
  let lv = i32(floor(lev));
  var direct = false;
  var rel = vec3f(0.0);
  if (pc.level_ok < lv) {
    rel = (at - pc.lo) * pc.inv_e;
    direct = all(rel >= vec3f(0.0)) && all(rel < vec3f(1.0));
  }
  var n = snode;
  var up = VT_NO_PARENT;
  var w = 0.0;
  if (!direct) {
    n = vt_locate(sys, n, pl, lv);
    if (n == VT_NONE) {
      vt_hint = vec3f(0.0, 1.0, 1e30);
      if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }
      return VtMarchSample(0.0, vec3f(0.0));
    }
    let node = vt_nodes[n];
    up = vt_node_parent(node);
    if (vt_node_level(node) == lv && up != VT_NO_PARENT && lev < f32(vt_max_level(sys))) {
      w = 1.0 - (lev - f32(lv));
    }
  }
  var halo_c1 = 0.0;
  if (direct) {
    let uvw = pc.base + clamp(rel, vec3f(0.0), vec3f(1.0)) * pc.step;
    halo_c1 = vt_atlas(1u, uvw).x * pc.scale;
  } else {
    halo_c1 = vt_fetch_dust(n, pl);
  }
  if (w > 0.0) {
    halo_c1 = mix(halo_c1, vt_fetch_dust(up, pl), w);
  }
  let gh = vt_gas_direct_with_heights(sys, pl, fpl);
  let gd = gh.gd;
  let hs = gh.hs;
  let bound = max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
  let d = gd.d;
  let h = hs.h;
  var phi = vec2f(1.0);
  vt_drawn = vec2f(1.0, 0.0);
  if ((mask & VT_GAMER) != 0u && vt_noise > 0.0 && (gd.a.x + gd.a.y + gd.a.z + gd.a.w + gd.clumped) > 0.0) {
    phi = vt_dust_field(vt_sys_row, dust_point(at, pl.z - d), fpl);
    vt_drawn = vec2f(phi.x, vt_noise);
    phi = mix(vec2f(1.0), phi, vt_noise);
  }
  let s0 = vt_sech2(d, h.x);
  let disc = vec4f(gd.a.x * s0, gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z), gd.a.w * vt_expp(d, h.w));
  let ksum = dot(disc, vt_phase_phi(phi, gd.calm)) + gd.clumped * s0 * phi.x;
  let kd = (ksum + halo_c1 * vt_halo_profile(sys, pl) * vt_halo_inside(sys, pl)) * lw;
  vt_smooth = (dot(disc, vec4f(1.0)) + gd.clumped * s0) * lw;
  var neb = vec3f(0.0);
  if ((mask & VT_NEB) != 0u) {
    let l3 = lw * lw * lw;
    neb = vec3f(vt_glowing(gd, d, h.x, hs.dig, fpl) * l3, 0.0);
  }
  if ((mask & VT_HI) != 0u) {
    let g = vt_hi_gain(pl);
    neb.z = (gd.a.y * vt_sech2(d, h.y) * g.x * phi.x + gd.a.z * vt_sech2(d, h.z) * g.y * vt_phase_phi(phi, gd.calm).z) * lw;
  }
  vt_hint = vec3f(0.0, 1.0, bound);
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }
  return VtMarchSample(kd, neb);
}

// Prim-free dense march sample: exact same physics as vt_sample_march when every
// active span node has zero primitives (no cavity, no solar layer, no coarse wall
// GAMER footprint, and no 32-float private u_dust_field copy).
fn vt_sample_dense(s_n: u32, s_sys: vec4u, s_node: vec4u, p: vec3f, fp: f32, mask: u32, pc: VtPageCache) -> VtMarchSample {
  var kd = 0.0;
  var smooth_k = 0.0;
  var neb = vec3f(0.0);
  var bound = 1e30;
  for (var k = 0u; k < s_n; k++) {
    let sys = s_sys[k];
    let snode = s_node[k];
    vt_sys_row = vt_systems[sys].tables.x;
    let lw = vt_local_per_world(sys);
    vt_hint_dl = vt_dir_to_local(sys, world_direction);
    let at = vt_dir_to_local(sys, p);
    let pl = at + vt_origin(sys);
    let fpl = max(fp, vt_frame.pix.y) * lw;
    let lev = vt_level(fpl, sys);
    let lv = i32(floor(lev));
    var direct = false;
    var rel = vec3f(0.0);
    if (k == 0u && pc.level_ok < lv) {
      rel = (at - pc.lo) * pc.inv_e;
      direct = all(rel >= vec3f(0.0)) && all(rel < vec3f(1.0));
    }
    var n = snode;
    var up = VT_NO_PARENT;
    var w = 0.0;
    if (!direct) {
      n = vt_locate(sys, n, pl, lv);
      if (n == VT_NONE) { continue; }
      let node = vt_nodes[n];
      up = vt_node_parent(node);
      if (vt_node_level(node) == lv && up != VT_NO_PARENT && lev < f32(vt_max_level(sys))) {
        w = 1.0 - (lev - f32(lv));
      }
    }
    var halo_c1 = 0.0;
    if (direct) {
      let uvw = pc.base + clamp(rel, vec3f(0.0), vec3f(1.0)) * pc.step;
      halo_c1 = vt_atlas(1u, uvw).x * pc.scale;
    } else {
      halo_c1 = vt_fetch_dust(n, pl);
    }
    if (w > 0.0) {
      halo_c1 = mix(halo_c1, vt_fetch_dust(up, pl), w);
    }
    let gh = vt_gas_direct_with_heights(sys, pl, fpl);
    let gd = gh.gd;
    let hs = gh.hs;
    bound = min(bound, max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x));
    let d = gd.d;
    let h = hs.h;
    var phi = vec2f(1.0);
    vt_drawn = vec2f(1.0, 0.0);
    if ((mask & VT_GAMER) != 0u && vt_noise > 0.0 && (gd.a.x + gd.a.y + gd.a.z + gd.a.w + gd.clumped) > 0.0) {
      phi = vt_dust_field(vt_sys_row, dust_point(at, pl.z - d), fpl);
      vt_drawn = vec2f(phi.x, vt_noise);
      phi = mix(vec2f(1.0), phi, vt_noise);
    }
    let s0 = vt_sech2(d, h.x);
    let disc = vec4f(gd.a.x * s0, gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z), gd.a.w * vt_expp(d, h.w));
    let ksum = dot(disc, vt_phase_phi(phi, gd.calm)) + gd.clumped * s0 * phi.x;
    kd += (ksum + halo_c1 * vt_halo_profile(sys, pl) * vt_halo_inside(sys, pl)) * lw;
    smooth_k += (dot(disc, vec4f(1.0)) + gd.clumped * s0) * lw;
    if ((mask & VT_NEB) != 0u) {
      let l3 = lw * lw * lw;
      neb += vec3f(vt_glowing(gd, d, h.x, hs.dig, fpl) * l3, 0.0);
    }
    if ((mask & VT_HI) != 0u) {
      let g = vt_hi_gain(pl);
      neb.z += (gd.a.y * vt_sech2(d, h.y) * g.x * phi.x + gd.a.z * vt_sech2(d, h.z) * g.y * vt_phase_phi(phi, gd.calm).z) * lw;
    }
  }
  vt_hint = vec3f(0.0, 1.0, bound);
  vt_smooth = smooth_k;
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }
  return VtMarchSample(kd, neb);
}

fn vt_sample_march(s_n: u32, s_sys: vec4u, s_node: vec4u, p: vec3f, fp: f32, mask: u32, pc: VtPageCache) -> VtMarchSample {
  var kd = 0.0;
  var smooth_k = 0.0;
  var neb = vec3f(0.0);
  var bound = 1e30;
  for (var k = 0u; k < s_n; k++) {
    let sys = s_sys[k];
    let snode = s_node[k];
    vt_load(sys);
    let lw = vt_local_per_world(sys);
    vt_hint_dl = vt_dir_to_local(sys, world_direction);
    let at = vt_dir_to_local(sys, p);
    let pl = at + vt_origin(sys);
    let fpl = max(fp, vt_frame.pix.y) * lw;
    let lev = vt_level(fpl, sys);
    let lv = i32(floor(lev));
    var direct = false;
    var rel = vec3f(0.0);
    if (k == 0u && pc.level_ok < lv) {
      rel = (at - pc.lo) * pc.inv_e;
      direct = all(rel >= vec3f(0.0)) && all(rel < vec3f(1.0));
    }
    var n = snode;
    var up = VT_NO_PARENT;
    var w = 0.0;
    if (!direct) {
      n = vt_locate(sys, n, pl, lv);
      if (n == VT_NONE) { continue; }
      let node = vt_nodes[n];
      up = vt_node_parent(node);
      if (vt_node_level(node) == lv && up != VT_NO_PARENT && lev < f32(vt_max_level(sys))) {
        w = 1.0 - (lev - f32(lv));
      }
    }
    var halo_c1 = 0.0;
    if (direct) {
      let uvw = pc.base + clamp(rel, vec3f(0.0), vec3f(1.0)) * pc.step;
      halo_c1 = vt_atlas(1u, uvw).x * pc.scale;
    } else {
      halo_c1 = vt_fetch_dust(n, pl);
    }
    if (w > 0.0) {
      halo_c1 = mix(halo_c1, vt_fetch_dust(up, pl), w);
    }
    // The disc's gas is read where the clouds drew it from (gather.wgsl); the bubble and the halo stay in place.
    var gk = GkMoved(pl, 1.0, 1.0, 0.0, vec3f(0.0));
    if (k == 0u) { gk = gk_move(pl, fpl); }
    let gh = vt_gas_direct_with_heights(sys, gk.p, fpl * gk.stretch);
    let gd = gh.gd;
    let hs = gh.hs;
    bound = min(bound, min(max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x) / gk.stretch, gk_step(pl) / DV_STEP_GK));
    let d = gd.d;
    let h = hs.h;
    let cav = vt_cavity(snode, pl);
    var phi = vec2f(1.0);
    var detail = vec2f(1.0);
    vt_drawn = vec2f(1.0, 0.0);
    vt_phi = 1.0;
    vt_phi_wide = 1.0;
    vt_lag = 0.0;
    var fine = fpl;
    if ((mask & VT_GAMER) != 0u && vt_noise > 0.0) {
      fine = max(fpl, hii_fine);
      // Large eddies are read where the gas came from, small ones where it is now, over one midplane.
      let mid = gk.p.z - d;
      let pair = dust_pair_drawn(dust_point(at + gk.by, mid), vec2f(fine, max(fine, select(hii_fp, cav.wall, cav.blend > 0.0))),
        dust_point(at, mid), gk.inner, gk.stretch);
      vt_lag = dust_lag * vt_noise;
      vt_drawn = vec2f(pair.x, vt_noise);
      phi = mix(vec2f(1.0), pair.xz, vt_noise);
      detail = mix(vec2f(1.0), pair.xz / max(vec2f(1e-3), pair.yw), vt_noise);
      vt_phi = phi.x;
      vt_phi_wide = mix(1.0, pair.y, vt_noise);
      vt_phi_fp = fine * mix(1.0, gk.stretch, select(1.0, gamer_resolve(gk.inner * GK_INNER / fine), gk.inner > 0.0));
    }
    let s0 = vt_sech2(d, h.x);
    let w_map = gk.dense * phi.x * (1.0 - cav.blend);
    let own = vt_phase_phi(phi, gd.calm) * (gk.dense * (1.0 - cav.blend));
    let disc = vec4f(gd.a.x * s0, gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z), gd.a.w * vt_expp(d, h.w));
    var ksum = dot(disc, own) + gd.clumped * s0 * w_map;
    if (cav.blend > 0.0) {
      let lay = vt_solar_layer(cav, pl.z, h.w) * vt_phase_phi(detail, gd.calm);
      ksum += lay.x + lay.y + lay.z + lay.w;
    }
    kd += ksum * (cav.f * lw) + halo_c1 * vt_halo_profile(sys, pl) * vt_halo_inside(sys, pl) * lw;
    smooth_k += (dot(disc, vec4f(1.0)) + gd.clumped * s0) * (gk.dense * cav.f * lw);
    if ((mask & VT_NEB) != 0u) {
      let l3 = lw * lw * lw;
      neb += vec3f(vt_glowing(gd, d, h.x, hs.dig, fine) * (l3 * gk.dense), 0.0);
    }
    if ((mask & VT_HI) != 0u) {
      let g = vt_hi_gain(pl);
      var hi = vec2f(gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z)) * own.yz;
      if (cav.blend > 0.0) { hi += vt_solar_layer(cav, pl.z, h.w).yz * vt_phase_phi(detail, gd.calm).yz; }
      neb.z += dot(hi, g) * (cav.f * lw);
    }
  }
  vt_hint = vec3f(0.0, 1.0, bound);
  vt_smooth = smooth_k;
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }
  return VtMarchSample(kd, neb);
}

// The gas's dust a unit length at a point without the noise and without clouds, as the light of regions meets it (region_froxel).
fn vt_smooth_dust(sys: u32, snode: u32, pl: vec3f, fpl: f32) -> f32 {
  vt_load(sys);
  let gh = vt_gas_direct_with_heights(sys, pl, fpl);
  let gd = gh.gd;
  let h = gh.hs.h;
  let s0 = vt_sech2(gd.d, h.x);
  var k = dot(vec4f(gd.a.x * s0, gd.a.y * vt_sech2(gd.d, h.y), gd.a.z * vt_sech2(gd.d, h.z), gd.a.w * vt_expp(gd.d, h.w)), vec4f(1.0)) + gd.clumped * s0;
  let cav = vt_cavity(snode, pl);
  k *= 1.0 - cav.blend;
  if (cav.blend > 0.0) { k += dot(vt_solar_layer(cav, pl.z, h.w), vec4f(1.0)); }
  return (k * cav.f + vt_fetch_dust(snode, pl) * vt_halo_profile(sys, pl) * vt_halo_inside(sys, pl)) * vt_local_per_world(sys);
}

// ------------------------------------------------------------ sampling
// Pure in (p, fp, epoch): never residency (a miss is counted, gate 0) or history.
fn vt_sample(s: VtSpan, p: vec3f, fp: f32, mask: u32) -> VtPhys {
  var unused: VtNode;
  return vt_sample_page(s, p, fp, mask, unused, false);
}

// The span node is the first directory entry. If it owns a resident
// brick and the sample resolves below this leaf, the entire owner lookup
// reduces to that entry. Recheck containment because vt_next nudges the
// entry point, and mip selection because the footprint grows along a ray.
// All other cases retain the exact level blend, ancestor and miss rules.
fn vt_sample_page(s: VtSpan, p: vec3f, fp: f32, mask: u32, page: VtNode, cached: bool) -> VtPhys {
  var x: VtPhys;
  x.p = p;
  x.sys = select(0u, s.sys[0], s.n > 0u);
  x.phi = vec2f(1.0);
  x.neb = vec4f(0.0); var bound=1e30;
  for (var k = 0u; k < s.n; k++) {
    let sys = s.sys[k];
    vt_load(sys);
    let lw = vt_local_per_world(sys);
    vt_hint_dl=vt_dir_to_local(sys,world_direction);
    let at = vt_dir_to_local(sys, p);
    let pl = at + vt_origin(sys);
    let fpl = max(fp, vt_frame.pix.y) * lw;
    let lev = vt_level(fpl, sys);
    let lv = i32(floor(lev));
    let direct = cached && k == 0u && page.child == 0u && vt_node_level(page) < lv &&
      (page.dust & VT_RESIDENT) != 0u && (page.dust & VT_SLOT_MASK) != VT_NO_SLOT && vt_contains(page, pl);
    var n = s.node[k] + 0u;
    var up = VT_NO_PARENT;
    var w = 0.0;
    if (!direct) {
      n = vt_locate(sys, n, pl, lv);
      if (n == VT_NONE) { continue; }
      let node = vt_nodes[n];
      up = vt_node_parent(node);
      if (vt_node_level(node) == lv && up != VT_NO_PARENT && lev < f32(vt_max_level(sys))) {
        w = 1.0 - (lev - f32(lv));
      }
    }
    if ((mask & (VT_DUST | VT_NEB)) != 0u) {
      var halo_c1 = 0.0;
      if (direct) { halo_c1 = vt_read_page(page, pl); }
      else { halo_c1 = vt_fetch_dust(n, pl); }
      if (w > 0.0) {
        halo_c1 = mix(halo_c1, vt_fetch_dust(up, pl), w);
      }
      let gh = vt_gas_direct_with_heights(sys, pl, fpl);
      let gd = gh.gd;
      let hs = gh.hs;
      bound=min(bound,max(vt_hint.z*vt_hint.y,0.5*vt_hint.x));
      let d = gd.d;
      let h = hs.h;
      let cav = vt_cavity(s.node[k], pl);
      // Phi multiplies the map's share ((1 - blend) x the bricks); inside the
      // Local Bubble's blend radius the plane-parallel solar layer's share keeps only
      // structure below the wall scale (Phi / Phi_wall), so the large modes cannot
      // evacuate the wall (live dust-volume-march).
      var phi = vec2f(1.0);
      var detail = vec2f(1.0);
      if ((mask & VT_GAMER) != 0u && (mask & VT_DUST) != 0u) {
        let pair = dust_pair(dust_point(at, pl.z - d), vec2f(fpl, max(fpl, cav.wall)));
        phi = pair.xz;
        detail = pair.xz / max(vec2f(1e-3), pair.yw);
      }
      if (k == 0u) { x.phi = vec2f(mix(phi.x, detail.x, cav.blend), phi.x); }
      if ((mask & VT_DUST) != 0u) {
        let s0 = vt_sech2(d, h.x);
        let w_map = phi.x * (1.0 - cav.blend);
        let kap = vec4f(gd.a.x * s0, gd.a.y * vt_sech2(d, h.y), gd.a.z * vt_sech2(d, h.z), gd.a.w * vt_expp(d, h.w)) * vt_phase_phi(phi, gd.calm) * (1.0 - cav.blend);
        var layer = vec4f(0.0);
        if (cav.blend > 0.0) { layer = vt_solar_layer(cav, pl.z, hs.h.w) * vt_phase_phi(detail, gd.calm); }
        x.kappa += (kap + layer) * (cav.f * lw);
        x.kappa_clumped += gd.clumped * s0 * w_map * cav.f * lw;
        // Circumgalactic dust is not part of the disc ISM the Local Bubble evacuates (live).
        x.kappa_halo += halo_c1 * vt_halo_profile(sys, pl) * vt_halo_inside(sys, pl) * lw;
      }
      if ((mask & VT_NEB) != 0u) {
        let l3 = lw * lw * lw;
        x.neb += vec4f(gd.young * vt_gauss(d, h.x) * l3, gd.dig * vt_expp(d, hs.dig) * l3, 0.0, 0.0);
      }
    }
  }
  vt_hint=vec3f(0,1,bound); if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }
  return x;
}

// Extinction per world unit in the picture's three bands, of dust in galaxy sys.
fn vt_kappa3(sys: u32, x: VtPhys) -> vec3f {
  let f = vt_band(sys, 0u);
  let total = x.kappa.x + x.kappa.y + x.kappa.z + x.kappa.w + x.kappa_clumped + x.kappa_halo;
  return total * f.xyz * f.w;
}

// Normalised to a mean of 1 over the sphere (the deposit's convention).
fn vt_hg(c: f32, g: f32) -> f32 {
  let g2 = g * g;
  let d = max(1.0 + g2 - 2.0 * g * c, 1e-6);
  return (1.0 - g2) / (d * sqrt(d));
}

// Volume emissivity of the gas toward the viewer (per band). The dust's own
// light comes from the starlight tables (starlight.wgsl).
fn vt_emit3(x: VtPhys, mask: u32) -> vec3f { return select(vec3f(0.0), neb_emit3(x.neb), (mask & VT_NEB) != 0u); }

// Unresolved fraction per age bin and band (8.2). Stars enter the tree in S3:
// until then every bin is fully unresolved (and holds no mass).
fn vt_handoff3(x: VtPhys, fp: f32) -> array<vec3f, 8> {
  return array<vec3f, 8>(vec3f(1.0), vec3f(1.0), vec3f(1.0), vec3f(1.0), vec3f(1.0), vec3f(1.0), vec3f(1.0), vec3f(1.0));
}

// Closed-form prim columns in [s.t0, s.t1), t-ordered. Named clouds are
// Gaussian ellipsoids: tau = tau0/s_min |d| e^(-q/2) / |M d| at closest
// approach, times the field's detail below the cloud: Phi(fine) / Phi(coarse),
// two conditional means of one field (no square root, no clamp). It is
// meant to redistribute the cloud's measured column, but Phi(coarse) is not
// exactly the conditional mean of Phi(fine): clouds keep 0.72-1.05 of their
// mass on the brick gate's sightlines (ruling 3 open: per-cloud normaliser).
fn vt_prims(s: VtSpan, ray: VtRay, hits: ptr<function, VtPrimHits>) -> u32 {
  (*hits).n = 0u;
  for (var k = 0u; k < s.n; k++) {
    let sys = s.sys[k];
    vt_load(sys);
    let lw = vt_local_per_world(sys);
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    let pr = vt_prim_range(s.node[k]);
    for (var i = 0u; i < pr.y; i++) {
      let q = vt_prims_buf[pr.x + i];
      let kind = q.kind_flags & 0xFFu;
      if (kind != VT_PRIM_CLOUD && kind != VT_PRIM_CLUSTER) { continue; }
      let m = q.rows;
      // u(t) = M (o + t d - c), M's rows stored as the matrix columns (explicit dots).
      let oc = ol - q.centre;
      let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
      let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
      let vv = max(dot(v, v), 1e-30);
      let ts = -dot(u0, v) / vv;
      // Distance at closest approach from the perpendicular part (no cancellation).
      let wq = u0 + ts * v;
      let soft = select(1.0, vt_glow_soft(m, (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw), kind == VT_PRIM_CLUSTER);
      let qq = dot(wq, wq) * soft;
      let at = select(ts, max(ts, ray.t0), kind == VT_PRIM_CLOUD);
      if (qq > 30.0 || at < s.t0 || at >= s.t1) { continue; }
      let pl = ol + at * dl;
      let s_big = 1.0 / sqrt(min(dot(m[0], m[0]), min(dot(m[1], m[1]), dot(m[2], m[2]))));
      let fp = (ray.fp0 + ray.fp_rate * max(at, 0.0)) * lw;
      var mean = q.params.x * length(dl) * exp(-0.5 * qq) / sqrt(vv);
      var detail = 1.0;
      if (kind == VT_PRIM_CLOUD) {
        mean *= vt_cloud_ahead((ray.t0 - ts) * sqrt(vv));
        if (mean < VT_CLOUD_LEAST) { continue; }
        let fine = max(fp, 0.02 * s_big);
        let coarse = max(fine, min(2.0 * s_big, q.params.y));
        detail = vt_cloud_detail(vt_dir_to_local(sys, ray.o) + at * dl, dl / sqrt(vv), q.centre.z, vec2f(fine, coarse), mean);
      }
      let col = mean * detail;
      if ((*hits).n >= 16u) {   // as in vt_prims_march
        var near = 16u;
        for (var h = 0u; h < 16u; h++) {
          if ((*hits).hit[h].kind == kind && (near == 16u || abs((*hits).hit[h].t - at) < abs((*hits).hit[min(near, 15u)].t - at))) { near = h; }
        }
        if (near == 16u || kind != VT_PRIM_CLOUD) { continue; }
        let had = (*hits).hit[near];
        (*hits).hit[near] = VtPrimHit(mix(had.t, at, col / max(had.tau_v + col, 1e-30)), had.tau_v + col, had.j_rec, kind, had.prim);
        continue;
      }
      var j = (*hits).n;
      while (j > 0u) {
        if (!((*hits).hit[j - 1u].t > at)) { break; }
        (*hits).hit[j] = (*hits).hit[j - 1u];
        j -= 1u;
      }
      (*hits).hit[j] = VtPrimHit(at, select(0.0, col, kind == VT_PRIM_CLOUD),
        select(0.0, col * soft * lw * lw, kind == VT_PRIM_CLUSTER), kind, pr.x + i);
      (*hits).n += 1u;
    }
  }
  return (*hits).n;
}

// ------------------------------------------------------------ where a column's dust lies
// The sheets' vertical integral over a step is exact, but the maps it multiplies
// (amplitudes, heights, halo bricks) vary along the ray. They are read at one
// point drawn from the vertical profile itself with the ray's jitter: the mean
// over the jitter is then the step's own column however the tree cuts the ray.
// (A fixed mid-step point can lie kiloparsecs from a thin sheet the step crosses,
// so every node face drew a straight edge.)
//
// Fraction of the way from a to b (signed heights in units of the scale height)
// below which a share j of the integral of exp(-|x|) lies.
fn vt_profile_at(a: f32, b: f32, j: f32) -> f32 {
  let x = abs(b - a);
  if (x < 1e-3) { return j; }
  if (a * b >= 0.0) {
    // One side of the sheet: measured from the nearer end.
    let from_a = abs(a) <= abs(b);
    let k = select(1.0 - j, j, from_a);
    let u = clamp(-log(max(1.0 - k * (1.0 - exp(-x)), 1e-30)) / x, 0.0, 1.0);
    return select(1.0 - u, u, from_a);
  }
  let wa = 1.0 - exp(-abs(a));
  let y = j * (wa + 1.0 - exp(-abs(b))) - wa;
  return clamp((abs(a) - sign(y) * log(max(1.0 - abs(y), 1e-30))) / x, 0.0, 1.0);
}
// Signed distance to the primary sheet at pl (vt_gas_direct's d alone: one map read).
fn vt_sheet_d(sys: u32, pl: vec3f, fpl: f32) -> f32 {
  let r0 = vt_systems[sys].tables.x + VT_SYS_COMP;
  let nc = min(bitcast<u32>(vt_tables[r0 + 4u].w), VT_MAX_COMP);
  var d = 0.0;
  for (var c = 0u; c < nc; c++) {
    let cr = r0 + c * VT_COMP_ROWS_SYS;
    let info = bitcast<vec4u>(vt_tables[cr + 4u]);
    if ((info.y & 1u) == 0u) { continue; }
    let q = mat4x3f(vt_tables[cr].xyz, vt_tables[cr + 1u].xyz, vt_tables[cr + 2u].xyz, vt_tables[cr + 3u].xyz) * vec4f(pl, 1.0);
    let geo = vt_tables[cr + 5u];
    let geom = vt_tables[info.z];
    let r = max(length(q.xy), 1e-9);
    let u = log(r / geom.x) / geom.y;
    let turns = (atan2(q.y, q.x) - vt_gas_block_row(info.z, u, 0u).w) / 6.283185307;
    let texel = r * max(geom.y / geom.z, 6.283185307 / geom.w);
    let lod = clamp(log2(max(fpl * geo.x, 1e-30) / texel), 0.0, f32(vt_gas_levels() - 1u));
    d = (q.z - vt_gas_sample(2u * info.x + 1u, u, turns - floor(turns), lod).x) / geo.x;
  }
  return d;
}
// The disc in a step whose ends lie at signed distances da and db from its sheet:
// the heights where the step comes nearest to the sheet, and the point (fraction
// of the step) that stands for its dust.
struct VtSheetAt { hs: VtHeights, s: f32 }
fn vt_sheet_at(pa: vec3f, pb: vec3f, da: f32, db: f32, jitter: f32) -> VtSheetAt {
  let dd = db - da;
  let w = vt_tables[vt_sys_row + 13u].w;
  let near = clamp(0.5 - 0.5 * (da + db) * dd / (dd * dd + w * w), 0.0, 1.0);
  let hs = vt_heights(mix(pa, pb, near));
  // The warm layer's exponential tail: the widest and, far out, the main one.
  let k = 1.813799364 / hs.h.z;
  return VtSheetAt(hs, vt_profile_at(da * k, db * k, jitter));
}
// Point of the halo chord [ha, hb] (ray t) that stands for its dust.
fn vt_halo_at(sys: u32, za: f32, zb: f32, jitter: f32) -> f32 {
  let r = vt_tables[vt_systems[sys].tables.x + 15u];
  if (r.z <= 0.0) { return jitter; }
  return vt_profile_at((za - r.y) / r.z, (zb - r.y) / r.z, jitter);
}
// Where the last column's dust lies (private, not part of the contract), for the
// light it scatters: ray t of the disc's and of the halo's, and their columns.
// neb: the gas's own light over the same step (vt_sample_march's neb, integrated).
struct VtColumnAt { t_disc: f32, t_halo: f32, disc: f32, halo: f32, neb: vec3f }
var<private> vt_col: VtColumnAt;
fn vt_col_begin() { vt_col = VtColumnAt(0.0, 0.0, 0.0, 0.0, vec3f(0.0)); }
// Adds one system's share; the points of overlapping systems average by column.
fn vt_col_disc(t: f32, c: f32) {
  if (c <= 0.0) { return; }
  vt_col.disc += c;
  vt_col.t_disc += (t - vt_col.t_disc) * (c / vt_col.disc);
}
fn vt_col_halo(t: f32, c: f32) {
  if (c <= 0.0) { return; }
  vt_col.halo += c;
  vt_col.t_halo += (t - vt_col.t_halo) * (c / vt_col.halo);
}

// One system's disc over a step from pa to pb (local, length len): the smooth
// column per phase (x H2 with its clumped part, y cold, z warm, w lifted) in
// closed form. Its gas light goes to vt_col. No cavity, no solar layer.
struct VtDiscColumn { hs: VtHeights, tau: vec4f, s: f32 }
fn vt_disc_column(sys: u32, pa: vec3f, pb: vec3f, len: f32, fpl: f32, jitter: f32) -> VtDiscColumn {
  let da = vt_sheet_d(sys, pa, fpl);
  let db = vt_sheet_d(sys, pb, fpl);
  let sh = vt_sheet_at(pa, pb, da, db, jitter);
  let gm = vt_gas_direct(sys, mix(pa, pb, sh.s), fpl);
  let h = sh.hs.h;
  let dd = db - da;
  let dm = 0.5 * (da + db);
  var f: vec4f;
  // Differences of the cumulative profiles lose f32 precision when the
  // step crosses a small fraction of a layer: Simpson's rule there.
  if (abs(dd) > 0.05 * min(h.x, min(h.y, min(h.z, h.w)))) {
    f = vec4f(vt_sech2_cdf_diff(da, db, h.x), vt_sech2_cdf_diff(da, db, h.y),
              vt_sech2_cdf_diff(da, db, h.z), vt_exp_cdf_diff(da, db, h.w)) * (len / dd);
  } else {
    let fa = vec4f(vt_sech2(da, h.x), vt_sech2(da, h.y), vt_sech2(da, h.z), vt_expp(da, h.w));
    let fm = vec4f(vt_sech2(dm, h.x), vt_sech2(dm, h.y), vt_sech2(dm, h.z), vt_expp(dm, h.w));
    let fb = vec4f(vt_sech2(db, h.x), vt_sech2(db, h.y), vt_sech2(db, h.z), vt_expp(db, h.w));
    f = (fa + 4.0 * fm + fb) * (len / 6.0);
  }
  let tau = gm.a * f + vec4f(gm.clumped * f.x, 0.0, 0.0, 0.0);
  // The 21 cm line, when the bands hold it.
  if (vt_tables[1].y > 0.0) { vt_col.neb.z += dot(tau.yz, vt_hi_gain(mix(pa, pb, sh.s))); }
  if (gm.young + gm.dig > 0.0) {
    let l2 = vt_local_per_world(sys) * vt_local_per_world(sys);
    let k = gm.young * l2;
    let k_dig = gm.dig * l2;
    if (abs(dd) > 0.05 * h.x) {
      vt_col.neb.x += k * max((vt_gauss_cdf(db, h.x) - vt_gauss_cdf(da, h.x)) * (len / dd), 0.0);
    } else {
      vt_col.neb.x += k * (vt_gauss(da, h.x) + 4.0 * vt_gauss(dm, h.x) + vt_gauss(db, h.x)) * (len / 6.0);
    }
    let hd = sh.hs.dig;
    if (abs(dd) > 0.05 * hd) {
      vt_col.neb.y += k_dig * vt_exp_cdf_diff(da, db, hd) * (len / dd);
    } else {
      vt_col.neb.y += k_dig * (vt_expp(da, hd) + 4.0 * vt_expp(dm, hd) + vt_expp(db, hd)) * (len / 6.0);
    }
  }
  return VtDiscColumn(sh.hs, tau, sh.s);
}

// Exact smooth-mean column (tau_V) per phase over [ta, tb] inside span s:
// differences of the cumulative profiles in d, divided by |dd/dt| (4.2).
// x H2 (+ clumped), y cold, z warm, w lifted (+ circumgalactic, profile none).
// No GAMER: Phi's mean is 1, so this is the expected column.
fn vt_sheet_column(s: VtSpan, ray: VtRay, ta: f32, tb: f32) -> vec4f {
  var col = vec4f(0.0);
  vt_col_begin();
  for (var k = 0u; k < s.n; k++) {
    let sys = s.sys[k];
    vt_load(sys);
    let lw = vt_local_per_world(sys);
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    let tm = 0.5 * (ta + tb);
    let pm = ol + dl * tm;
    let fpl = max(ray.fp0 + ray.fp_rate * tm, vt_frame.pix.y) * lw;
    let lv = i32(floor(vt_level(fpl, sys)));
    let pa = ol + dl * ta;
    let pb = ol + dl * tb;
    let len = (tb - ta) * length(dl);  // local length
    let dc = vt_disc_column(sys, pa, pb, len, fpl, ray.jitter);
    let hs = dc.hs;
    let cv = vt_cavity(s.node[k], pm);
    let cav = cv.f;
    // The halo over the part of the step inside its ellipsoid (Simpson there).
    let hc = vt_halo_chord(sys, ol, dl);
    let ha = max(ta, hc.x);
    let hb = min(tb, hc.y);
    var halo = 0.0;
    if (hb > ha) {
      let za = (ol + dl * ha).z;
      let zb = (ol + dl * hb).z;
      let th = mix(ha, hb, vt_halo_at(sys, za, zb, ray.jitter));
      let ph = ol + dl * th;
      let n = vt_locate(sys, s.node[k], ph, lv);
      if (n != VT_NONE) { halo = vt_fetch_dust(n, ph) * vt_halo_mean_exp(sys, za, zb) * vt_halo_fade(sys, dl, hc, ha, hb) * (hb - ha) * length(dl); }
      vt_col_halo(th, halo);
    }
    // The solar layer's share (plane-parallel; Simpson over the step, blend at the midpoint).
    var lay = vec4f(0.0);
    if (cv.blend > 0.0) {
      lay = (vt_solar_layer(cv, (ol + dl * ta).z, hs.h.w) + 4.0 * vt_solar_layer(cv, pm.z, hs.h.w) + vt_solar_layer(cv, (ol + dl * tb).z, hs.h.w)) * (len / 6.0);
    }
    let disc = (dc.tau * (1.0 - cv.blend) + lay) * cav;
    vt_col_disc(mix(ta, tb, dc.s), disc.x + disc.y + disc.z + disc.w);
    col += disc + vec4f(0.0, 0.0, 0.0, halo);
  }
  return col;
}

// Prim-free single-system smooth-mean column over [ta, tb]: exact same physics as
// vt_sheet_column when the span has zero primitives (no vt_cavity, no vt_solar_layer,
// no vt_load / u_dust_field).
fn vt_sheet_column_dense1(sys: u32, snode: u32, ray_o: vec3f, ray_d: vec3f, fp0: f32, fp_rate: f32, ta: f32, tb: f32, jitter: f32) -> f32 {
  vt_col_begin();
  vt_sys_row = vt_systems[sys].tables.x;
  let lw = vt_local_per_world(sys);
  let ol = vt_to_local(sys, ray_o);
  let dl = vt_dir_to_local(sys, ray_d);
  let fpl = max(fp0 + fp_rate * 0.5 * (ta + tb), vt_frame.pix.y) * lw;
  let lv = i32(floor(vt_level(fpl, sys)));
  let pa = ol + dl * ta;
  let pb = ol + dl * tb;
  let len = (tb - ta) * length(dl);
  let dc = vt_disc_column(sys, pa, pb, len, fpl, jitter);
  let hc = vt_halo_chord(sys, ol, dl);
  let ha = max(ta, hc.x);
  let hb = min(tb, hc.y);
  if (hb > ha) {
    let za = (ol + dl * ha).z;
    let zb = (ol + dl * hb).z;
    let th = mix(ha, hb, vt_halo_at(sys, za, zb, jitter));
    let ph = ol + dl * th;
    let n = vt_locate(sys, snode, ph, lv);
    if (n != VT_NONE) { vt_col_halo(th, vt_fetch_dust(n, ph) * vt_halo_mean_exp(sys, za, zb) * vt_halo_fade(sys, dl, hc, ha, hb) * (hb - ha) * length(dl)); }
  }
  vt_col_disc(mix(ta, tb, dc.s), dc.tau.x + dc.tau.y + dc.tau.z + dc.tau.w);
  return vt_col.disc + vt_col.halo;
}

// ------------------------------------------------------------ span-outside bounds & block integrator
// (1 - exp(-x)) / x for x >= 0 without cancellation near 0.
fn vt_phi1(x: f32) -> f32 {
  if (x < 1e-3) { return 1.0 - x * (0.5 - x * (0.16666667 - 0.04166667 * x)); }
  return (1.0 - exp(-x)) / x;
}

// Footprint-banded conservative upper bound on GAMER multiplier Phi over a span
// whose minimum local footprint is fpl_min. Reads vt_tables[0] ([all4, 1, 2, 3] bands).
fn vt_phi_max(sys: u32, fpl_min: f32) -> f32 {
  let r = vt_systems[sys].tables.x;
  if (vt_tables[r + 1u].x == 0.0) { return 1.0; }
  let scale = vt_tables[r];
  let hi = vt_tables[0];
  if (scale.y < 1.04) { return hi.x; }
  let base = (max(fpl_min, 0.0) / scale.x) * max(1.0, scale.w);
  if (base >= 0.5) { return 1.0; }
  var f0 = 1.0;
  for (var k = 0u; k < 4u; k++) { f0 *= scale.y * GAMER_LAC[k]; }
  if (base * f0 >= 0.5) { return hi.y; }
  for (var k = 4u; k < 8u; k++) { f0 *= scale.y * GAMER_LAC[k]; }
  if (base * f0 >= 0.5) { return hi.z; }
  for (var k = 8u; k < 12u; k++) { f0 *= scale.y * GAMER_LAC[k]; }
  if (base * f0 >= 0.5) { return hi.w; }
  return hi.x;
}

// Exact average of vt_halo_profile(sys, z) = exp(-|z - halo.y| / halo.z) over [za, zb].
fn vt_halo_mean_exp(sys: u32, za_loc: f32, zb_loc: f32) -> f32 {
  let halo = vt_tables[vt_systems[sys].tables.x + 15u];
  if (halo.z <= 0.0) { return 1.0; }
  let h = max(halo.z, 1e-6);
  let a = (za_loc - halo.y) / h;
  let b = (zb_loc - halo.y) / h;
  let dz = abs(b - a);
  if (dz < 1e-5) { return exp(-0.5 * abs(a + b)); }
  if (a * b < 0.0) {
    let aa = abs(a);
    let bb = abs(b);
    return (aa * vt_phi1(aa) + bb * vt_phi1(bb)) / dz;
  }
  return exp(-min(abs(a), abs(b))) * vt_phi1(dz);
}

// Prim-free homogeneous block column integrator for a certified sub-span [ta, tb].
// Returns tau_V (its light: vt_col). Uses r16float halo-only C1 directly
// without u_dust_field or vt_cavity.
fn vt_block_column_dense(s: VtSpan, ray: VtRay, ta: f32, tb: f32, pure_halo: bool) -> f32 {
  vt_col_begin();
  for (var k = 0u; k < s.n; k++) {
    let sys = s.sys[k];
    vt_sys_row = vt_systems[sys].tables.x;
    let lw = vt_local_per_world(sys);
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    let dl_len = length(dl);
    let len = (tb - ta) * dl_len;
    let fpl = max(ray.fp0 + ray.fp_rate * 0.5 * (ta + tb), vt_frame.pix.y) * lw;
    let n = s.node[k];
    let nd = vt_nodes[n];
    let hc = vt_halo_chord(sys, ol, dl);
    let ha = max(ta, hc.x);
    let hb = min(tb, hc.y);
    if (hb > ha) {
      let za = (ol + dl * ha).z;
      let zb = (ol + dl * hb).z;
      let th = mix(ha, hb, vt_halo_at(sys, za, zb, ray.jitter));
      let ph = ol + dl * th;
      let fph = max(ray.fp0 + ray.fp_rate * (0.5 * (ha + hb)), vt_frame.pix.y) * lw;
      let levh = vt_level(fph, sys);
      let lvh = i32(floor(levh));
      let direct = nd.child == 0u && vt_node_level(nd) < lvh;
      var c1x = 0.0;
      if (direct) {
        c1x = vt_read_page(nd, ph);
      } else {
        let nu = vt_locate(sys, n, ph, lvh);
        if (nu != VT_NONE) {
          c1x = vt_fetch_dust(nu, ph);
          let nund = vt_nodes[nu];
          let up = vt_node_parent(nund);
          if (vt_node_level(nund) == lvh && up != VT_NO_PARENT && levh < f32(vt_max_level(sys))) {
            let w = 1.0 - (levh - f32(lvh));
            if (w > 0.0) {
              c1x = mix(c1x, vt_fetch_dust(up, ph), w);
            }
          }
        }
      }
      vt_col_halo(th, c1x * vt_halo_mean_exp(sys, za, zb) * vt_halo_fade(sys, dl, hc, ha, hb) * (hb - ha) * dl_len);
    }
    if (pure_halo) { continue; }
    let dc = vt_disc_column(sys, ol + dl * ta, ol + dl * tb, len, fpl, ray.jitter);
    vt_col_disc(mix(ta, tb, dc.s), dc.tau.x + dc.tau.y + dc.tau.z + dc.tau.w);
  }
  return vt_col.disc + vt_col.halo;
}

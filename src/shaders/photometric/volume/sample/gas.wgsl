// The gas maps read at a place: sheets, single clouds, scale heights. Part of vt-sample.wgsl.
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
  return mix(vt_tables[gb + GAS_PARAM_PROFILE + 2u * i + k], vt_tables[gb + GAS_PARAM_PROFILE + 2u * (i + 1u) + k], x - f32(i));
}
// young: star-forming weight; dig: the same light spread over the diffuse ionised layer (gas-maps.ts spreadDig).
struct VtGasDirect { a: vec4f, clumped: f32, d: f32, young: f32, dig: f32, calm: f32, looseGlow: f32, looseDust: f32, at: vec3f }

fn vt_phase_density(gd: VtGasDirect, h: vec4f, s0: f32) -> vec4f {
  let warm = gd.a.z * vt_sech2(gd.d, h.z) + gd.looseDust;
  return vec4f(gd.a.x * s0, gd.a.y * vt_sech2(gd.d, h.y), warm, gd.a.w * vt_expp(gd.d, h.w));
}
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
// The nodes' bounds are of the map without the gas that the regions' clouds give back from afar: with it a disc holds at most this many times as much.
fn vt_afar_most(sys: u32) -> f32 { return 1.0 + vt_tables[vt_systems[sys].tables.x + VT_SYS_AFAR].x; }
// Face-on amplitudes per phase (H2, cold, warm, lifted; local units), clumped
// H2, and d = z - z0 of the primary sheet at local pl, footprint fpl (local).
fn vt_gas_direct(sys: u32, pl: vec3f, fpl: f32) -> VtGasDirect {
  var g = VtGasDirect(vec4f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, pl);
  let r0 = vt_systems[sys].tables.x + VT_SYS_COMP;
  let nc = min(bitcast<u32>(vt_tables[r0 + VT_PART_INFO].w), VT_MAX_COMP);
  for (var c = 0u; c < nc; c++) {
    let cr = r0 + c * VT_PART_ROWS;
    let q = mat4x3f(vt_tables[cr].xyz, vt_tables[cr + 1u].xyz, vt_tables[cr + 2u].xyz, vt_tables[cr + 3u].xyz) * vec4f(pl, 1.0);
    let info = bitcast<vec4u>(vt_tables[cr + VT_PART_INFO]);
    let geo = vt_tables[cr + VT_PART_GEOM];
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
    g.clumped += aux.w * edge * (1.0 + vt_tables[vt_systems[sys].tables.x + VT_SYS_AFAR].x);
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
// threads: the accepted look (generator/index.ts cloudThreads), read as its pictures read it: once, where the ray passes nearest, at that
// place of the galaxy. The pattern is dense on sheets, and a cut draws them as thin, dark, branching threads.
fn vt_cloud_detail(rel: vec3f, along: vec3f, z: f32, fp: vec2f, mean: f32, threads: f32) -> f32 {
  if (threads > 0.5) { let pair = dust_pair(dust_point(rel, 0.0), fp); return pair.x / max(pair.y, 1e-3); }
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
  let g = vt_tables[vt_sys_row + VT_SYS_GEOM];
  let u = log(max(length(pl.xy), 1e-9) / g.x) / g.y;
  let row = vt_gas_row(u, 0u);
  return VtHeights(vec4f(max(row.xyz, vec3f(1e-9)), g.w), vt_tables[vt_sys_row + VT_SYS_DIG].x);
}

struct VtGasAndHeights { gd: VtGasDirect, hs: VtHeights }
// #wraps gas
fn vt_gas_direct_with_heights(sys: u32, pl: vec3f, fpl: f32) -> VtGasAndHeights {
  var g = VtGasDirect(vec4f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, pl);
  let r0 = vt_sys_row + VT_SYS_COMP;
  let nc = min(bitcast<u32>(vt_tables[r0 + VT_PART_INFO].w), VT_MAX_COMP);
  let g_sys = vt_tables[vt_sys_row + VT_SYS_GEOM];
  let levels = f32(vt_gas_levels() - 1u);
  let own = vt_tables[vt_sys_row + VT_SYS_DIG];
  var hs = VtHeights(vec4f(1e-9, 1e-9, 1e-9, g_sys.w), own.x);
  var got_h = false;
  var hx = 1e30;
  var hy = 1e30;
  for (var c = 0u; c < nc; c++) {
    let cr = r0 + c * VT_PART_ROWS;
    let q = mat4x3f(vt_tables[cr].xyz, vt_tables[cr + 1u].xyz, vt_tables[cr + 2u].xyz, vt_tables[cr + 3u].xyz) * vec4f(pl, 1.0);
    let info = bitcast<vec4u>(vt_tables[cr + VT_PART_INFO]);
    let geo = vt_tables[cr + VT_PART_GEOM];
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
    g.clumped += aux.w * edge * (1.0 + vt_tables[vt_systems[sys].tables.x + VT_SYS_AFAR].x);
    g.young += aux.z * edge * geo.x * geo.x;
    g.dig += aux.y * edge * geo.x * geo.x;
    if ((info.y & 1u) != 0u) { g.d = (q.z - aux.x) / geo.x; }
  }
  if (!got_h) { hs = vt_heights(pl); }
  // The accepted look gives the warm layer the whole pattern, as the old march did.
  g.calm = select(VT_CALM * exp(-own.y * g.young), 0.0, vt_tables[vt_sys_row + VT_SYS_FIELD_PHASE].w > 0.5);
  vt_hint = vec3f(hx, hy, min(hs.h.x, min(hs.h.y, hs.h.z)));
  return VtGasAndHeights(g, hs);
}

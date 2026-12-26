// Closed columns through disc and halo, and where in them the dust lies. Part of vt-sample.wgsl.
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
  let nc = min(bitcast<u32>(vt_tables[r0 + VT_PART_INFO].w), VT_MAX_COMP);
  var d = 0.0;
  for (var c = 0u; c < nc; c++) {
    let cr = r0 + c * VT_PART_ROWS;
    let info = bitcast<vec4u>(vt_tables[cr + VT_PART_INFO]);
    if ((info.y & 1u) == 0u) { continue; }
    let q = mat4x3f(vt_tables[cr].xyz, vt_tables[cr + 1u].xyz, vt_tables[cr + 2u].xyz, vt_tables[cr + 3u].xyz) * vec4f(pl, 1.0);
    let geo = vt_tables[cr + VT_PART_GEOM];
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
  let w = vt_tables[vt_sys_row + VT_SYS_GEOM].w;
  let near = clamp(0.5 - 0.5 * (da + db) * dd / (dd * dd + w * w), 0.0, 1.0);
  let hs = vt_heights(mix(pa, pb, near));
  // The warm layer's exponential tail: the widest and, far out, the main one.
  let k = 1.813799364 / hs.h.z;
  return VtSheetAt(hs, vt_profile_at(da * k, db * k, jitter));
}
// Point of the halo chord [ha, hb] (ray t) that stands for its dust.
fn vt_halo_at(sys: u32, za: f32, zb: f32, jitter: f32) -> f32 {
  let r = vt_tables[vt_systems[sys].tables.x + VT_SYS_HALO];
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
  if (vt_tables[VT_FRAME_STEPS].y > 0.0) { vt_col.neb.z += dot(tau.yz, vt_hi_gain(mix(pa, pb, sh.s))); }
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

// Single-system smooth-mean column over [ta, tb]: exact same physics as vt_sheet_column,
// a cavity with it (no vt_load / u_dust_field).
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
  let pm = mix(pa, pb, 0.5);
  let cv = vt_cavity(snode, pm);
  var lay = vec4f(0.0);
  if (cv.blend > 0.0) {
    lay = (vt_solar_layer(cv, pa.z, dc.hs.h.w) + 4.0 * vt_solar_layer(cv, pm.z, dc.hs.h.w) + vt_solar_layer(cv, pb.z, dc.hs.h.w)) * (len / 6.0);
  }
  let disc = (dc.tau * (1.0 - cv.blend) + lay) * cv.f;
  vt_col_disc(mix(ta, tb, dc.s), disc.x + disc.y + disc.z + disc.w);
  return vt_col.disc + vt_col.halo;
}

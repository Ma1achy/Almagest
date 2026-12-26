// The ray's own state: one interval, glows, the step in the sheet, the aim. Part of dust-volume-march.wgsl.
// ------------------------------------------------------------ ray state
// One ray's running column, emission and depth bookkeeping (private: WGSL
// functions cannot capture the entry point's locals).
var<private> m_tau: f32;
var<private> m_smooth: f32; // depth of the gas maps' dust in front, without the noise (dv_reads)
var<private> m_trans: Light;
// Spectra of the recombination and diffuse gas light.
var<private> gas_hii: Light;
var<private> gas_dig: Light;
var<private> gas_hi: Light;
// Level of the first content node on the ray, relative to the root (-1: none): the Level of detail view.
var<private> m_lvl: i32;
var<private> m_emis: Light;
var<private> m_cursor: f32;
var<private> m_far: f32;
var<private> m_cross: array<f32, 24>;
var<private> m_k: u32;
var<private> m_threshold: f32;
var<private> m_start: f32;
var<private> m_finish: f32;
// Optical depth above the last crossing level and its depth moment: the
// final interval ends where linear growth would put that centroid, so the
// knots stay continuous as the total passes a crossing level.
var<private> m_tail_m: f32;
var<private> m_tail_c: f32;
var<private> m_dlen: f32;
var<private> m_jit: f32;

// Transparent intervals integrate stars as a gap up to their back face.
// Dense spans handle the leading gap once and carry stars in each step.
fn m_interval(a: f32, b: f32, dtau: f32, add: Light, tm: f32, stars_inline: bool, detail: f32) {
  let k_ext = l_ext();
  if (!stars_inline && m_cursor < min(b, m_far)) {
    m_emis += star_gap(m_eye, m_dir, m_dlen, m_cursor, min(b, m_far), m_tau, m_jit);
    m_cursor = min(b, m_far);
  }
  sg_at(a);
  if (dtau > 0.0) {
    let step_t = l_attn(k_ext, dtau, 60.0);
    if (l_any(add)) {
      let phi = l_self(k_ext, dtau, step_t);
      let e = l_mul(l_mul(m_trans, phi), add);
      m_emis += e;
      sg_light(l_show(phi) * l_show(add), tm, detail);
      dv_moment(e, tm);
    }
    sg_dust(dtau, l_show(step_t), tm);
    m_trans = l_mul(m_trans, step_t);
  } else {
    if (l_any(add)) {
      let e = l_mul(m_trans, add);
      m_emis += e;
      sg_light(l_show(add), tm, detail);
      dv_moment(e, tm);
    }
    return;
  }
  let next = m_tau + dtau;
  if (m_tau <= 0.0) { m_start = a; }
  let k0 = m_k;
  while (m_k < DV_CROSS && next >= m_threshold) {
    let f = (m_threshold - m_tau) / max(dtau, 1e-12);
    m_cross[m_k] = a + f * (b - a);
    m_k += 1u;
    m_threshold = dv_cross_level(m_k);
  }
  if (m_k > k0) {
    m_tail_m = next - dv_cross_level(m_k - 1u);
    m_tail_c = m_tail_m * 0.5 * (m_cross[m_k - 1u] + b);
  } else {
    m_tail_m += dtau;
    m_tail_c += dtau * 0.5 * (a + b);
  }
  m_finish = b;
  m_tau = next;
}

fn m_glow_colour(tag: u32) -> Light {
  if (tag == VT_GLOW_YOUNG) { return m_neb_young; }
  if (tag >= VT_GLOW_SUM) {
    let m = vt_prims_buf[tag - VT_GLOW_SUM].rows;
    return m_neb_high * m[0].x + m_neb_h * m[0].y + m_neb_low * m[0].z + m_neb_rim * m[1].x;
  }
  if (tag >= VT_GLOW_HII) { return hii_lines(tag - VT_GLOW_HII, vec4f(vec3f(1.0), HII_RIM_MEAN)); }
  return l_cluster(tag);
}
// Light of each glow of a span, and after them of each nebula: their colours do not change along it.
var<private> m_glow_lit: array<Light, 24>;
// After vt_prims_march and m_enter.
fn m_glow_begin(hits: ptr<function, VtMarchHits>) {
  for (var i = 0u; i < (*hits).glows; i++) { m_glow_lit[i] = m_glow_colour((*hits).glow[i].tag) * (*hits).glow[i].val; }
  for (var i = 0u; i < (*hits).nebs; i++) {
    let g = (*hits).neb[i];
    m_glow_lit[16u + i] = m_neb_high * g.val.x + m_neb_h * g.val.y + m_neb_low * g.val.z + m_neb_rim * g.val.w + m_neb_young * g.young;
  }
}
// wisp: density structure of the ionised gas here; a region too small or far for its map still shows it.
// Clusters' light between the last call and t1: a compact complex has a
// normalized Gaussian chord and its own catalogue SED.
fn m_glow(hits: ptr<function, VtMarchHits>, t1: f32, wisp: f32) -> Light {
  var j = l_zero();
  for (var i = 0u; i < (*hits).glows; i++) {
    let g = (*hits).glow[i];
    let at = vt_gauss_cdf(t1 - g.t, 1.0 / g.rate);
    if (at > g.at) { j += m_glow_lit[i] * ((at - g.at) * select(1.0, wisp, g.tag >= VT_GLOW_HII && g.tag != VT_GLOW_YOUNG)); }
    if (g.half > 0.0) { j += dv_region_glow(g, (g.begin - g.t) * g.rate, (t1 - g.t) * g.rate); }
    (*hits).glow[i].at = at;
    (*hits).glow[i].begin = t1;
  }
  for (var i = 0u; i < (*hits).nebs; i++) {
    let g = (*hits).neb[i];
    let at = vt_gauss_cdf(t1 - g.t, 1.0 / g.rate);
    if (at > g.at) { j += m_glow_lit[16u + i] * (at - g.at); }
    (*hits).neb[i].at = at;
  }
  // #place neb_light
  return j;
}

// A named cloud: a screen at its closest approach.
// Step control (BRICKS 7.3, S1 rule; S2 replaces it with node curvature
// bounds). Across the sheets: c_v of the thinnest layer height, or half the
// distance to the nearest sheet when the ray is far from every one, over
// the rate the ray crosses it (per unit t). Returns t units.
const DV_STEP_V: f32 = 0.35;
// #wraps sheet_step
fn m_sheet_step(sys: u32, pl: vec3f, dl: vec3f, fpl: f32) -> f32 {
  let r0 = vt_systems[sys].tables.x + VT_SYS_COMP;
  let nc = min(bitcast<u32>(vt_tables[r0 + VT_PART_INFO].w), VT_MAX_COMP);
  let hs = vt_heights(pl);
  let h = min(hs.h.x, min(hs.h.y, hs.h.z));
  var step = 1e30;
  for (var c = 0u; c < nc; c++) {
    let cr = r0 + c * VT_PART_ROWS;
    let m = mat4x3f(vt_tables[cr].xyz, vt_tables[cr + 1u].xyz, vt_tables[cr + 2u].xyz, vt_tables[cr + 3u].xyz);
    let q = m * vec4f(pl, 1.0);
    let dq = m * vec4f(dl, 0.0);
    let info = bitcast<vec4u>(vt_tables[cr + VT_PART_INFO]);
    let geo = vt_tables[cr + VT_PART_GEOM];
    let geom = vt_tables[info.z];
    let r = max(length(q.xy), 1e-9);
    let u = log(r / geom.x) / geom.y;
    let turns = (atan2(q.y, q.x) - vt_gas_block_row(info.z, u, 0u).w) / 6.283185307;
    // The warp (aux.x) varies on kiloparsecs: read it from the coarse mips.
    let lod = f32(vt_gas_levels() - 1u) - 2.0;
    let z0 = vt_gas_sample(2u * info.x + 1u, u, turns - floor(turns), max(lod, 0.0)).x;
    let d = abs(q.z - z0) / geo.x;
    let rate = abs(dq.z) / geo.x;
    step = min(step, DV_STEP_V * max(h, 0.5 * d) / max(rate, 1e-30));
  }
  return step;
}

// Smooth kappa bounds exclude the GAMER multiplier: Phi above this is rare
// enough that a span this thin stays below the transparency limit.
const DV_PHI_MAX: f32 = 8.0;
const DV_TRANSPARENT: f32 = 1e-3;
// A step whose disc cannot reach this column has only halo dust. Far below any
// disc the picture shows: where a node face cuts the sheet the short piece has a
// small column of its own, and leaving it out drew the face as a thin dark line.
const DV_NO_DISC: f32 = 1e-9;

// The ray through full-resolution position xp (its samples at m_jit of each step).
fn m_aim(xp: vec2f, jitter: f32) {
  dv_froxel_aim(xp);
  m_jit = jitter;
  let ray = pixel_ray(xp);
  m_dlen = ray.d_len;
  // #flow fl_d = ray.slope;
  m_dir = ray.dir;
  m_eye = u_acc.at.xyz + ray.eye;
  m_k = 0u;
  dv_cross_begin();
  m_threshold = dv_cross_level(0u);
  m_tau = 0.0;
  m_smooth = 0.0;
  m_trans = l_attn(l_zero(), 0.0, 60.0);
  m_lvl = -1;
  m_emis = l_zero();
  m_start = 0.0;
  m_finish = 0.0;
  m_tail_m = 0.0;
  m_tail_c = 0.0;
}

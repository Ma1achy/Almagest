// From exp/closure-cache tools/closure-cache/build.wgsl (0e599c3b), with the step carry of arch/octree 0513281b,
// a step scale (u_acc.cfg.y) and a crop (band.yz = its corner).
// Appended to the resolved march source. cc_main is dust-volume-march.wgsl main
// with the same physics functions, split into depth segments: every step, gap
// and thin column ends at a segment cut, and light is attenuated only by the
// dust since the segment's own front. Cuts are fixed in the world, so two
// cameras share them: spheres about the anchor eye inside a galaxy, planes
// facing the anchor camera for a distant one (a sphere there loses f32 depth). Averages `phase.y` jitter points
// in one dispatch.
struct CcParams {
  centre: vec4f,             // xyz = cut centre, or plane normal (flag 8), w = field filter (fraction of the step)
  radii: array<vec4f, 4>,    // 15 interior cuts, ascending
  phase: vec4u,              // x first point, y points, z flags (1: mean transmission, 2: no dust light, 4: march on behind opaque dust, 8: planes, 16: attenuate the whole ray before averaging), w range (first segment | end segment << 8; 0 all) | grid step << 16 (march texels a stored ray covers along each axis; 0 is 1)
  jitter: array<vec4f, 64>,
}
@group(2) @binding(2) var<uniform> ccp: CcParams;
@group(0) @binding(12) var cc_dist: texture_storage_2d_array<r32float, write>;
@group(0) @binding(13) var cc_steps: texture_storage_2d_array<r32uint, write>;
@group(0) @binding(30) var cc_seg: texture_storage_2d_array<rgba32float, write>;
const CC_K: u32 = 16u;

var<private> ct: array<f32, 16>;      // end of segment j in t (last: 1e30)
var<private> cs_i: u32;
var<private> cs_tr: vec3f;            // transmittance since this segment's front
var<private> cs_E: array<vec3f, 16>;
var<private> cs_tau: array<f32, 16>;
var<private> cs_me: array<vec2f, 16>; // emission luminance, times distance
var<private> cs_ma: array<vec2f, 16>; // absorbed fraction, times distance
var<private> cs_n: array<u32, 16>;

fn cc_at(t: f32) {
  while (cs_i < CC_K - 1u && t >= ct[cs_i]) { cs_i += 1u; cs_tr = vec3f(1.0); }
}
fn cc_next(t: f32) -> f32 {
  for (var j = cs_i; j < CC_K; j++) { if (ct[j] > t) { return ct[j]; } }
  return 1e30;
}
fn cc_light(e: vec3f, t: f32) {
  cs_E[cs_i] += e;
  let w = dv_lum(e);
  cs_me[cs_i] += vec2f(w, w * t);
}
fn cc_dust(dtau: f32, step_t: vec3f, t: f32) {
  let w = dv_lum(cs_tr * (vec3f(1.0) - step_t));
  cs_ma[cs_i] += vec2f(w, w * t);
  cs_tr *= step_t;
  cs_tau[cs_i] += dtau;
  m_tau += dtau;
}
fn cc_gap(begin: f32, end: f32) {
  if (end <= begin) { return; }
  let fp_rate = 2. * m_dlen / obs.reserved0.y;
  var t = begin;
  for (var i = 0u; i < DV_MAX_STEPS && t < end; i++) {
    cc_at(t);
    let fp = max(t + obs.screen_cfg.z, 0.) * fp_rate;
    let step = max(2. * occ_grow(m_tau) * dv_level_w(m_eye + m_dir * t) / m_dlen, fp / m_dlen) * u_acc.cfg.y;
    let dt = min(min(step, end - t), ct[cs_i] - t);
    let tm = t + m_jit * dt;
    cc_light(cs_tr * star_emis(m_eye + m_dir * tm, max(fp, ccp.centre.w * dt * m_dlen)) * (dt * m_dlen), tm);
    cs_n[cs_i] += 1u;
    t += dt;
  }
}
fn cc_interval(dtau: f32, add: vec3f, tm: f32) {
  if (dtau > 0.0) {
    let x = obs.k_ext_flags.xyz * dtau;
    let step_t = exp(-min(x, vec3f(60.0)));
    let small = vec3f(1.0) - 0.5 * x + (x * x) * 0.16666667;
    let phi = select((vec3f(1.0) - step_t) / max(x, vec3f(1e-4)), small, x < vec3f(1e-3));
    cc_light(cs_tr * phi * add, tm);
    cc_dust(dtau, step_t, tm);
  } else { cc_light(cs_tr * add, tm); }
}
fn cc_hit(h: VtMarchHit, dust_on: f32, emit: bool) {
  if (h.tag != 0xFFFFFFFFu) {
    if (emit) { cc_light(cs_tr * cluster_sed[2u * h.tag].xyz * h.val, h.t); }
  } else {
    let d = h.val * dust_on;
    if (d > 0.0) { cc_dust(d, exp(-min(obs.k_ext_flags.xyz * d, vec3f(60.0))), h.t); }
  }
}
fn cc_point(g: vec2u, p: u32) -> vec3f {
  var r: vec3<u32>;
  for (var d = 0u; d < 3u; d++) {
    let k = dv_blue_index(g, d);
    r[d] = (u_blue[k / 8u][(k / 2u) % 4u] >> (16u * (k % 2u))) & 0xffffu;
  }
  return dv_texel_jitter(ccp.jitter[p].xyz, r);
}

fn cc_ray(gid: vec2u, jit: vec3f) {
  let focal = obs.reserved0.y;
  m_jit = jit.x;
  let px = 2.0 * f32(max(ccp.phase.w >> 16u, 1u));
  let xp = (f32(gid.x) + jit.y) * px;
  let yp = (f32(gid.y) + jit.z) * px;
  let d_v = vec3f((xp - obs.cam_r0.w) / focal, (yp - obs.cam_r1.w) / focal, -1.0);
  let d_len = length(d_v);
  let dir = vec3f(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v));
  let shift = obs.screen_cfg.z;
  let pan = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let o_v = vec3f(d_v.xy * shift, 0.0);
  let eye = pan + vec3f(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v));
  m_eye = eye; m_dir = dir; m_dlen = d_len;
  m_tau = 0.0; cs_i = 0u; cs_tr = vec3f(1.0);
  for (var j = 0u; j < CC_K; j++) { cs_E[j] = vec3f(0.0); cs_tau[j] = 0.0; cs_me[j] = vec2f(0.0); cs_ma[j] = vec2f(0.0); }
  let near = obs.reserved0.z - shift;
  let oc = eye - ccp.centre.xyz;
  let qa = dot(dir, dir);
  let qb = dot(oc, dir);
  for (var j = 0u; j < CC_K - 1u; j++) {
    let R = ccp.radii[j / 4u][j % 4u];
    if ((ccp.phase.z & 8u) != 0u) { ct[j] = max(near, (R - dot(ccp.centre.xyz, eye)) / dot(ccp.centre.xyz, dir)); continue; }
    let q = qb * qb - qa * (dot(oc, oc) - R * R);
    ct[j] = select(near, max(near, (-qb + sqrt(max(q, 0.0))) / qa), q > 0.0);
  }
  ct[CC_K - 1u] = 1e30;
  let seg_lo = ccp.phase.w & 255u; let seg_hi = (ccp.phase.w >> 8u) & 255u;
  let r0 = select(near, ct[max(seg_lo, 1u) - 1u], seg_lo > 0u);
  let r1 = select(1e20, ct[max(seg_hi, 1u) - 1u], seg_hi > 0u && seg_hi < CC_K);
  let k_ext = obs.k_ext_flags.xyz;
  let k_term = dv_termination_rate(k_ext, false);
  let term_tau = select(dv_termination_tau(), 1e9, (ccp.phase.z & 4u) != 0u);
  occ_k = select(k_term, 0.0, (ccp.phase.z & 4u) != 0u);
  let pix = 2.0 / focal;
  dv_fr = dv_froxel_range();
  dv_fr_uv = vec2f(xp, yp) * 0.5 / (u_acc.cfg.z * vec2f(textureDimensions(t_froxel).xy));
  let inv_log = 1.0 / log2(dv_fr.y / dv_fr.x);
  dv_fr_log = vec2f(inv_log, -log2(dv_fr.x) * inv_log);
  m_cursor = 1e20; m_far = -1e20;
  for (var i = 0u; i < u32(clips[0].cfg.z); i++) {
    let a = local_position(i, eye);
    let u = vec3f(dot(dir, clips[i].lv[0].xyz), dot(dir, clips[i].lv[1].xyz), dot(dir, clips[i].lv[2].xyz));
    let di = 1. / select(u, vec3f(1e-12), abs(u) < vec3f(1e-12));
    let lo = (-clips[i].cfg.w - a) * di; let hi = (clips[i].cfg.w - a) * di;
    let en = min(lo, hi); let ex = max(lo, hi);
    let t0 = max(near, max(en.x, max(en.y, en.z))); let t1 = min(ex.x, min(ex.y, ex.z));
    if (t1 > t0) { m_cursor = min(m_cursor, t0); m_far = max(m_far, t1); }
  }
  let stars_on = !(clips[0].spheroid.w > 0.);
  var left = 0.0;
  m_cursor = max(m_cursor, r0); m_far = min(m_far, r1);
  if (!stars_on) { m_cursor = m_far; }
  let dust_on = obs.flux_cfg.w;
  let lit = (ccp.phase.z & 2u) == 0u;
  var steps = 0u;
  var stop = r0;
  if (vt_frame.epoch.z > 0u && (stars_on || dust_on > 0.0)) {
    let fp_rate = d_len * pix;
    var ray = VtRay(eye, r0, dir, r1, shift * fp_rate, fp_rate, jit.x, 0.0);
    var cur = vt_begin(ray);
    let k_hi = max(k_ext.x, max(k_ext.y, k_ext.z));
    let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, stars_on);
    neb_hii = bitcast<vec3f>(vec3u(peak[0], peak[1], peak[2]));
    neb_dig = bitcast<vec3f>(vec3u(peak[3], peak[4], peak[5]));
    var mhits: VtMarchHits;
    loop {
      if (steps >= DV_MAX_STEPS || k_term * m_tau > term_tau) { break; }
      let span = vt_next(&cur, false);
      if (span.n == 0u) { if (span.t1 >= ray.t1) { break; } continue; }
      let len = span.t1 - span.t0;
      let np = vt_prims_march(span, ray, &mhits);
      let page = vt_nodes[span.node[0]];
      let owner = page.dust & VT_SLOT_MASK;
      if (np == 0u && span.n == 1u && owner != VT_NO_SLOT &&
          span.kappa_max * len * d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
        var ta = span.t0;
        for (var q = 0u; q < CC_K && ta < span.t1; q++) {
          let tb = min(span.t1, cc_next(ta));
          steps += 1u;
          let col = vt_sheet_column(span, ray, ta, tb);
          let c = col.x + col.y + col.z + col.w;
          if (c > 0.0 && dust_on > 0.0) {
            if (m_cursor < min(tb, m_far)) { cc_gap(m_cursor, min(tb, m_far)); m_cursor = min(tb, m_far); }
            cc_at(ta);
            cs_n[cs_i] += 1u;
            let tm = ta + jit.x * (tb - ta);
            cc_interval(c * dust_on, select(vec3f(0.0), dv_froxel(tm) * c, lit), tm);
            stop = tb;
          }
          ta = tb;
        }
        continue;
      }
      if (m_cursor < min(span.t0, m_far)) { cc_gap(m_cursor, min(span.t0, m_far)); }
      m_cursor = max(m_cursor, min(span.t1, m_far));
      let pc = vt_make_page_cache(page);
      let s_n = span.n;
      let s_sys = vec4u(span.sys[0], span.sys[1], span.sys[2], span.sys[3]);
      let s_node = vec4u(span.node[0], span.node[1], span.node[2], span.node[3]);
      let t_end = span.t1;
      var t = span.t0;
      world_direction = dir;
      var vert = 1e30;
      for (var k = 0u; k < s_n; k++) {
        let j = s_sys[k]; vt_load(j);
        let d = vt_dir_to_local(j, dir);
        vert = min(vert, m_sheet_step(j, vt_to_local(j, eye) + d * t, d, span_fp(ray, t) * vt_local_per_world(j)));
      }
      var hi = 0u;
      while (t < t_end) {
        if (steps >= DV_MAX_STEPS) { break; }
        steps += 1u;
        cc_at(t);
        cs_n[cs_i] += 1u;
        let fp = span_fp(ray, t);
        let along = 1.4 * max(fp, dv_level_w(eye + dir * t));
        let step_t = max(min(along / d_len, vert), fp / d_len) * u_acc.cfg.y;
        let plan = dv_plan(step_t, left);
        let dt = min(min(plan, t_end - t), ct[cs_i] - t);
        left = plan - dt;
        while (hi < np && mhits.hit[hi].t < t + dt) { cc_hit(mhits.hit[hi], dust_on, stars_on); hi += 1u; }
        let tm = t + jit.x * dt;
        let step_w = dt * d_len;
        let fpg = max(fp, ccp.centre.w * step_w);
        let pt = eye + dir * tm;
        let ms = vt_sample_march(s_n, s_sys, s_node, pt, fpg, mask, pc);
        vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
        let kd = ms.kd;
        var add = vec3f(0.0);
        if (stars_on) { add = (star_emis(pt, fpg) + ms.neb.x * neb_hii + ms.neb.y * neb_dig) * step_w; }
        if (kd > 0.0 && dust_on > 0.0 && lit) { add += dv_froxel(tm) * (kd * step_w); }
        if (kd > 0.0 || stars_on) {
          cc_interval(kd * step_w * dust_on, add, tm);
          stop = t + dt;
          if (k_term * m_tau > term_tau) { break; }
        }
        t += dt;
      }
      while (hi < np) { cc_hit(mhits.hit[hi], dust_on, stars_on); hi += 1u; }
    }
  }
  if (m_cursor < m_far && k_term * m_tau <= term_tau) { cc_gap(m_cursor, m_far); }
  let deep = 11.0 / max(k_term, 1e-12);
  if (k_term * m_tau > term_tau && m_tau < deep) {
    let d = deep - m_tau;
    cc_dust(d, exp(-min(k_ext * d, vec3f(60.0))), stop);
  }
}

@compute @workgroup_size(16, 2, 1)
fn cc_main(@builtin(global_invocation_id) local_gid: vec3<u32>) {
  let at = vec2<u32>(local_gid.x, local_gid.y + band.x);
  let dims = textureDimensions(cc_seg);
  if (at.x >= dims.x || at.y >= dims.y) { return; }
  let gid = at + band.yz;
  let n = f32(ccp.phase.y);
  let kv = dv_lum(obs.k_ext_flags.xyz);
  var E: array<vec3f, 16>;
  var T: array<f32, 16>;
  var M: array<vec2f, 16>;
  for (var j = 0u; j < CC_K; j++) { cs_n[j] = 0u; }
  for (var p = 0u; p < ccp.phase.y; p++) {
    cc_ray(gid, cc_point(gid, ccp.phase.x + p));
    if ((ccp.phase.z & 16u) != 0u) { // whole ray, same cuts: attenuate before averaging
      var tr = vec3f(1.0); var e = vec3f(0.0); var t = 0.0;
      for (var j = 0u; j < CC_K; j++) { e += tr * cs_E[j]; tr *= exp(-obs.k_ext_flags.xyz * cs_tau[j]); t += cs_tau[j]; cs_E[j] = vec3f(0.0); cs_tau[j] = 0.0; }
      cs_E[0] = e; cs_tau[0] = t;
    }
    var behind = 0.0;
    for (var q = CC_K; q > 0u; q--) {
      let j = q - 1u;
      E[j] += cs_E[j];
      T[j] += select(cs_tau[j], exp(-kv * cs_tau[j]), (ccp.phase.z & 1u) != 0u);
      M[j] += cs_me[j] + cs_ma[j] * behind;
      behind = dv_lum(cs_E[j]) + exp(-kv * cs_tau[j]) * behind;
    }
  }
  for (var j = 0u; j < CC_K; j++) {
    var tau = T[j] / n;
    if ((ccp.phase.z & 1u) != 0u) { tau = max(0.0, -log(max(tau, 1e-30)) / kv); }
    textureStore(cc_seg, at, j, vec4f(E[j] / n, tau));
    textureStore(cc_dist, at, j, vec4f(select(1e30, M[j].y / max(M[j].x, 1e-30), M[j].x > 0.0), 0.0, 0.0, 0.0));
    textureStore(cc_steps, at, j, vec4u(cs_n[j], 0u, 0u, 0u));
  }
}

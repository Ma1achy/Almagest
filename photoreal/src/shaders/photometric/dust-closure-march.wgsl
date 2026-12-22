// Appended to the march (dust-volume-march.wgsl), whose physics it calls: the
// same ray integral as `main`, split at the planes of a closure page
// (dust-closure.wgsl). Every step, gap and thin column ends at a cut, and light
// is attenuated only by the dust since the segment's own front.
// #import ./dust-closure.wgsl
@group(2) @binding(2) var<uniform> cl: ClosureU;
@group(0) @binding(12) var cl_out_dist: texture_storage_2d_array<r32float, write>;
@group(0) @binding(30) var cl_out_seg: texture_storage_2d_array<rgba16float, write>;

var<private> cl_end: array<f32, 4>;      // end of segment j in t (last: 1e30)
var<private> cs_i: u32;
var<private> cs_tr: vec3f;            // transmittance since this segment's front
var<private> cs_E: array<vec3f, 4>;
var<private> cs_tau: array<f32, 4>;
var<private> cs_me: array<vec2f, 4>; // emission luminance, times distance
var<private> cs_ma: array<vec2f, 4>; // absorbed fraction, times distance

fn cl_at(t: f32) {
  while (cs_i < CL_K - 1u && t >= cl_end[cs_i]) { cs_i += 1u; cs_tr = vec3f(1.0); }
}
fn cl_next(t: f32) -> f32 {
  for (var j = cs_i; j < CL_K; j++) { if (cl_end[j] > t) { return cl_end[j]; } }
  return 1e30;
}
fn cl_light(e: vec3f, t: f32) {
  cs_E[cs_i] += e;
  let w = dv_lum(e);
  cs_me[cs_i] += vec2f(w, w * t);
}
fn cl_dust(dtau: f32, step_t: vec3f, t: f32) {
  let w = dv_lum(cs_tr * (vec3f(1.0) - step_t));
  cs_ma[cs_i] += vec2f(w, w * t);
  cs_tr *= step_t;
  cs_tau[cs_i] += dtau;
  m_tau += dtau;
}
fn cl_gap(begin: f32, end: f32) {
  if (end <= begin) { return; }
  let fp_rate = 2. * m_dlen / obs.reserved0.y;
  var t = begin;
  for (var i = 0u; i < DV_MAX_STEPS && t < end; i++) {
    cl_at(t);
    let fp = max(t + obs.screen_cfg.z, 0.) * fp_rate;
    let step = max(2. * occ_grow(m_tau) * dv_level_w(m_eye + m_dir * t) / m_dlen, fp / m_dlen);
    let dt = min(min(step, end - t), cl_end[cs_i] - t);
    let tm = t + m_jit * dt;
    cl_light(cs_tr * star_emis(m_eye + m_dir * tm, max(fp, cl.lim.z * dt * m_dlen)) * (dt * m_dlen), tm);
    t += dt;
  }
}
fn cl_interval(dtau: f32, add: vec3f, tm: f32) {
  if (dtau > 0.0) {
    let x = obs.k_ext_flags.xyz * dtau;
    let step_t = exp(-min(x, vec3f(60.0)));
    let small = vec3f(1.0) - 0.5 * x + (x * x) * 0.16666667;
    let phi = select((vec3f(1.0) - step_t) / max(x, vec3f(1e-4)), small, x < vec3f(1e-3));
    cl_light(cs_tr * phi * add, tm);
    cl_dust(dtau, step_t, tm);
  } else { cl_light(cs_tr * add, tm); }
}
fn cl_hit(h: VtMarchHit, dust_on: f32, emit: bool) {
  if (h.tag != 0xFFFFFFFFu) {
    if (emit) { cl_light(cs_tr * cluster_sed[2u * h.tag].xyz * h.val, h.t); }
  } else {
    let d = h.val * dust_on;
    if (d > 0.0) { cl_dust(d, exp(-min(obs.k_ext_flags.xyz * d, vec3f(60.0))), h.t); }
  }
}
fn cl_point(g: vec2u, p: u32) -> vec3f {
  var r: vec3<u32>;
  for (var d = 0u; d < 3u; d++) {
    let k = dv_blue_index(g, d);
    r[d] = (u_blue[k / 8u][(k / 2u) % 4u] >> (16u * (k % 2u))) & 0xffffu;
  }
  return dv_texel_jitter(cl.jitter[p].xyz, r);
}

// `origin` is the page's ray origin in the frame of this uniform's camera. part 0: the whole ray, split at the joins;
// 1: what a page inside a galaxy stores; 2: what it leaves to each frame.
fn cl_ray_march(gid: vec2u, jit: vec3f, origin: vec3f, part: u32) {
  let focal = obs.reserved0.y;
  m_jit = jit.x;
  let xp = (f32(gid.x) + jit.y) * 2.0;
  let yp = (f32(gid.y) + jit.z) * 2.0;
  let d_v = vec3f((xp - obs.cam_r0.w) / focal, (yp - obs.cam_r1.w) / focal, -1.0);
  let d_len = length(d_v);
  let dir = vec3f(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v));
  let shift = obs.screen_cfg.z;
  let pan = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let o_v = vec3f(d_v.xy * shift, 0.0);
  let eye = pan + vec3f(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v));
  m_eye = eye; m_dir = dir; m_dlen = d_len;
  m_tau = 0.0; cs_i = 0u; cs_tr = vec3f(1.0);
  for (var j = 0u; j < CL_K; j++) { cs_E[j] = vec3f(0.0); cs_tau[j] = 0.0; cs_me[j] = vec2f(0.0); cs_ma[j] = vec2f(0.0); }
  let near = obs.reserved0.z - shift;
  var r0 = near;
  var r1 = 1e20;
  let rim = cl_cut(eye - origin, dir, 0u);
  if (part == 1u) { r0 = max(near, rim); }
  if (part == 2u) { r1 = max(near, rim); }
  for (var j = 0u; j < CL_K; j++) { cl_end[j] = select(max(r0, cl_cut(eye - origin, dir, j + 1u)), 1e30, part == 2u || j == CL_K - 1u); }
  let k_ext = obs.k_ext_flags.xyz;
  let k_term = dv_termination_rate(k_ext, false);
  let term_tau = dv_termination_tau();
  occ_k = k_term;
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
  m_cursor = max(m_cursor, r0); m_far = min(m_far, r1);
  if (!stars_on) { m_cursor = m_far; }
  let dust_on = obs.flux_cfg.w;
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
        for (var q = 0u; q < CL_K && ta < span.t1; q++) {
          let tb = min(span.t1, cl_next(ta));
          steps += 1u;
          let col = vt_sheet_column(span, ray, ta, tb);
          let c = col.x + col.y + col.z + col.w;
          if (c > 0.0 && dust_on > 0.0) {
            if (m_cursor < min(tb, m_far)) { cl_gap(m_cursor, min(tb, m_far)); m_cursor = min(tb, m_far); }
            cl_at(ta);
            let tm = ta + jit.x * (tb - ta);
            cl_interval(c * dust_on, dv_froxel(tm) * c, tm);
            stop = tb;
          }
          ta = tb;
        }
        continue;
      }
      if (m_cursor < min(span.t0, m_far)) { cl_gap(m_cursor, min(span.t0, m_far)); }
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
        cl_at(t);
        let fp = span_fp(ray, t);
        let along = 1.4 * max(fp, dv_level_w(eye + dir * t));
        let step_t = max(min(along / d_len, vert), fp / d_len);
        let dt = min(min(step_t, t_end - t), cl_end[cs_i] - t);
        while (hi < np && mhits.hit[hi].t < t + dt) { cl_hit(mhits.hit[hi], dust_on, stars_on); hi += 1u; }
        let tm = t + jit.x * dt;
        let step_w = dt * d_len;
        let fpg = max(fp, cl.lim.z * step_w);
        let pt = eye + dir * tm;
        let ms = vt_sample_march(s_n, s_sys, s_node, pt, fpg, mask, pc);
        vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
        let kd = ms.kd;
        var add = vec3f(0.0);
        if (stars_on) { add = (star_emis(pt, fpg) + ms.neb.x * neb_hii + ms.neb.y * neb_dig) * step_w; }
        if (kd > 0.0 && dust_on > 0.0) { add += dv_froxel(tm) * (kd * step_w); }
        if (kd > 0.0 || stars_on) {
          cl_interval(kd * step_w * dust_on, add, tm);
          stop = t + dt;
          if (k_term * m_tau > term_tau) { break; }
        }
        t += dt;
      }
      while (hi < np) { cl_hit(mhits.hit[hi], dust_on, stars_on); hi += 1u; }
    }
  }
  if (m_cursor < m_far && k_term * m_tau <= term_tau) { cl_gap(m_cursor, m_far); }
  let deep = 11.0 / max(k_term, 1e-12);
  if (k_term * m_tau > term_tau && m_tau < deep) {
    let d = deep - m_tau;
    cl_dust(d, exp(-min(k_ext * d, vec3f(60.0))), stop);
  }
}

var<private> cl_od: array<f32, 4>;
// Mean over the page's points of one texel's ray. Dust is averaged as transmittance or as optical depth (size.w);
// the second is darker by 4 levels at the Sun, and which is right there is open.
var<private> cl_E: array<vec3f, 4>;
var<private> cl_dist: array<f32, 4>;
fn cl_mean(gid: vec2u, first: u32, n: u32, origin: vec3f, part: u32) {
  let kv = dv_lum(obs.k_ext_flags.xyz);
  var T: array<f32, 4>;
  var M: array<vec2f, 4>;
  for (var j = 0u; j < CL_K; j++) { cl_E[j] = vec3f(0.0); }
  for (var p = 0u; p < n; p++) {
    cl_ray_march(gid, cl_point(gid, first + p), origin, part);
    var behind = 0.0;
    for (var q = CL_K; q > 0u; q--) {
      let j = q - 1u;
      let tr = exp(-kv * cs_tau[j]);
      cl_E[j] += cs_E[j] / f32(n);
      T[j] += select(tr, cs_tau[j], cl.size.w > 0.5) / f32(n);
      M[j] += cs_me[j] + cs_ma[j] * behind;
      behind = dv_lum(cs_E[j]) + tr * behind;
    }
  }
  for (var j = 0u; j < CL_K; j++) {
    cl_od[j] = select(max(0.0, -log(max(T[j], 1e-30)) / kv), T[j], cl.size.w > 0.5);
    cl_dist[j] = select(1e30, M[j].y / max(M[j].x, 1e-30), M[j].x > 0.0);
  }
}

// One slice of a page: every `slices`-th row pair, for the page's own camera (obs).
@compute @workgroup_size(16, 2, 1)
fn cl_build(@builtin(global_invocation_id) id: vec3u) {
  let gid = vec2u(id.x, 2u * (cl.grid.y * (id.y / 2u) + cl.grid.x) + (id.y & 1u));
  if (any(vec2f(gid) < cl.need.xy) || any(vec2f(gid) >= cl.need.zw)) { return; }
  cl_mean(gid, cl.grid.z, cl.grid.w, vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w), select(0u, 1u, cl.cuts.w > 0.0));
  for (var j = 0u; j < CL_K; j++) {
    textureStore(cl_out_seg, gid, j, vec4f(cl_E[j] * cl.lim.w, cl_od[j]));
    textureStore(cl_out_dist, gid, j, vec4f(cl_dist[j], 0.0, 0.0, 0.0));
  }
}

// March the rays entering the frame, which the page does not hold, for this frame's camera (obs).
@compute @workgroup_size(16, 2, 1)
fn cl_fill(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(out_t))) { return; }
  let ray = cl_ray(cl.now, vec2f(id.xy));
  if (cl_covered(ray.o, ray.d)) { return; }
  let origin = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w) - cl.now.at.xyz;
  cl_mean(id.xy, 0u, select(2u, 1u, cl.cuts.w > 0.0), origin, 0u);
  var E = vec3f(0.0);
  var tr = vec3f(1.0);
  for (var k = 0u; k < CL_K; k++) {
    E += tr * cl_E[k];
    tr *= exp(-obs.k_ext_flags.xyz * cl_od[k]);
    let a = select(cl_cut(ray.o, ray.d, k), cl.lim.x, k == 0u); let b = cl_cut(ray.o, ray.d, k + 1u);
    let s = select(clamp(cl_dist[k], a, max(a, b)), 0.5 * (a + b), cl_dist[k] > 1e29);
    cl_tau[k + 1u] = cl_od[k]; cl_pos[k + 1u] = s; cl_wid[k + 1u] = max(min(s - a, b - s), 0.0);
  }
  let K = cl_knots();
  let dl = length(ray.d);
  textureStore(out_a, id.xy, vec4f(K[0], K[1], K[2], K[3]));
  textureStore(out_b, id.xy, vec4f(K[4], K[5], K[6], K[7]));
  textureStore(out_t, id.xy, vec4f(cl_od[0] + cl_od[1] + cl_od[2] + cl_od[3], E * obs.flux_cfg.y / (dl * dl * dl)));
}

// Inside a galaxy: the part nearer than a page, for this frame's camera (obs).
@compute @workgroup_size(16, 2, 1)
fn cl_near(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(out_t))) { return; }
  let origin = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w) - cl.now.at.xyz;
  cl_mean(id.xy, 0u, 1u, origin, 2u);
  textureStore(out_a, id.xy, vec4f(cl_E[0], cl_od[0]));
  textureStore(out_b, id.xy, vec4f(cl_dist[0], 0.0, 0.0, 0.0));
}

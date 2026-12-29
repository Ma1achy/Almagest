const CL_TAG: u32 = 0x800000u;
const CL_GATHER_BASE: u32 = 0u;
const CL_LIST_CAP: u32 = 32u;
const CL_FRONT_BASE: u32 = 32u;
const CL_CACHE_BASE: u32 = 160u;
const CL_CACHE_CAP: u32 = 256u;
const CL_CACHE_NODES: u32 = 24u;

var<private> cl_gather: vec2u;
var<private> cl_front: array<vec2u, VT_MAX_OVERLAP>;
var<private> cl_slots: array<u32, 416>;
var<private> cl_texel_rays: u32 = 0u;
var<private> cl_cache_nodes: u32 = 0u;
var<private> cl_cache_used: u32 = 0u;
var<private> cl_node_key: array<u32, 24>;
var<private> cl_node_span: array<vec2u, 24>;
var<private> cl_mid_eye: vec3f;
var<private> cl_mid_dir: vec3f;
var<private> cl_mid_dlen: f32 = 1.0;
var<private> cl_nh: u32 = 0u;
var<private> cl_wisp_glows: u32 = 0u;

fn cl_prim_at(pr: vec2u, i: u32) -> u32 {
  if ((pr.x & CL_TAG) != 0u) { return cl_slots[(pr.x & 0x7FFFFFu) + i]; }
  return pr.x + i;
}

fn cl_push_list(list: vec2u, base: u32, cap: u32, slot: u32) -> vec2u {
  if (list.y == 0u) {
    cl_slots[base] = slot;
    return vec2u(CL_TAG | base, 1u);
  }
  if ((list.x & CL_TAG) != 0u) {
    if (list.y < cap) {
      cl_slots[base + list.y] = slot;
      return vec2u(list.x, list.y + 1u);
    }
    var lo: u32 = slot;
    var hi: u32 = slot;
    for (var j = 0u; j < cap; j++) {
      let s = cl_slots[base + j];
      lo = min(lo, s);
      hi = max(hi, s);
    }
    return vec2u(lo, hi - lo + 1u);
  }
  let lo = min(list.x, slot);
  let hi = max(list.x + list.y - 1u, slot);
  return vec2u(lo, hi - lo + 1u);
}

fn cl_texel_begin(gid: vec2u, rays: u32) {
  cl_texel_rays = rays;
  cl_cache_nodes = 0u;
  cl_cache_used = 0u;
  if (rays > 1u) {
    let mid = pixel_ray(vec2f(gid) * 2.0 + vec2f(1.0));
    cl_mid_eye = u_acc.at.xyz + mid.eye;
    cl_mid_dir = mid.dir;
    cl_mid_dlen = mid.d_len;
  }
}

fn cl_texel_end() {
  cl_texel_rays = 0u;
  cl_cache_nodes = 0u;
  cl_cache_used = 0u;
}

fn cl_cone_meets(
  kind: u32, q: VtPrim, sys: u32, ta: f32, tb: f32, near: f32, shift: f32,
  lw: f32, ol: vec3f, dl: vec3f, k_cone: f32, fp_scale: f32, cone_tb: f32,
) -> bool {
  if (kind == VT_PRIM_CAVITY) { return false; }
  let vv = max(dot(dl, dl), 1e-30);
  if (kind == VT_PRIM_SHELL) {
    // source: rm_shell (kinds/remnant/march.wgsl) cuts on the line at rm_reach2 <= q.params.z^2, adds a 30-sigma^2 Gaussian (10 r_mean^2 + 7.5 fp^2), and integrates mapped sides inside g.z + (0.12 slope + 0.02) g.x + 2 px.
    let oc = vt_from_centre(sys, cl_mid_eye, q);
    let v_len = sqrt(vv);
    let t_bound = (length(oc) + k_cone * abs(shift) + q.params.z) / max(v_len - k_cone, 1e-30);
    let r_line = q.params.z + k_cone * (t_bound + abs(shift));
    let by_line = oc - (dot(oc, dl) / vv) * dl;
    if (dot(by_line, by_line) > r_line * r_line) { return false; }
    let row = u32(q.params.x);
    let pc = q.params.y;
    let g = vt_tables[row];
    let c = vt_tables[row + SHELL_SIZE];
    let t_prim = (length(oc) + k_cone * abs(shift)) / max(lw, 1e-30) + abs(shift);
    let fp_max = fp_scale * t_prim;
    let r_mean = g.x / pc;
    let r_gauss = sqrt(10.0 * r_mean * r_mean + 7.5 * fp_max * fp_max);
    let r_map = (g.z + (0.12 * c.y + 0.02) * g.x) / pc + 2.0 * fp_max;
    let r = max(r_gauss, r_map) + cone_tb;
    let tc = clamp(-dot(oc, dl) / vv, ta, tb);
    let by = oc + tc * dl;
    return dot(by, by) <= r * r;
  }
  if (kind == VT_PRIM_PN) {
    // source: pn_glow (pn-march.wgsl) cuts on the line at q.params.z^2 + 7.5 fp^2 and spans max(grid^2, 10 rms^2) + 7.5 fp^2.
    let oc = vt_from_centre(sys, cl_mid_eye, q);
    let t_prim = (length(oc) + k_cone * abs(shift)) / max(lw, 1e-30) + abs(shift);
    let fp_max = fp_scale * t_prim;
    let r0 = sqrt(q.params.z * q.params.z + 7.5 * fp_max * fp_max);
    let v_len = sqrt(vv);
    let t_bound = (length(oc) + k_cone * abs(shift) + r0) / max(v_len - k_cone, 1e-30);
    let r_line = r0 + k_cone * (t_bound + abs(shift)) + 1e-5;
    let by_line = oc - (dot(oc, dl) / vv) * dl;
    if (dot(by_line, by_line) > r_line * r_line) { return false; }
    let g = vt_tables[u32(q.params.x) + PN_SIZE];
    let pc = q.params.y;
    let rg = max(q.params.z, max(g.x, g.z) / pc);
    let rms = g.y / pc;
    let r = sqrt(max(rg * rg, 10.0 * rms * rms) + 7.5 * fp_max * fp_max) + cone_tb + 1e-5;
    let tc = clamp(-dot(oc, dl) / vv, ta, tb);
    let by = oc + tc * dl;
    return dot(by, by) <= r * r;
  }
  if (kind == VT_PRIM_SUM) {
    // source: vt_glow_add (glow.wgsl) cuts Gaussians at 30 * (sigma^2 + 0.25 fp^2).
    let oc = ol - q.centre;
    let tc = clamp(-dot(oc, dl) / vv, ta, tb);
    let t_prim = (length(oc) + k_cone * abs(shift)) / max(lw, 1e-30) + abs(shift);
    let fp_max = fp_scale * t_prim;
    let r = sqrt(30.0 * (max(q.params.x, q.params.y) + 0.25 * fp_max * fp_max)) + cone_tb;
    let by = oc + tc * dl;
    return dot(by, by) <= r * r;
  }
  if (kind == VT_PRIM_HII) {
    let oc = ol - q.centre;
    let tc = clamp(-dot(oc, dl) / vv, ta, tb);
    let t_prim = (length(oc) + k_cone * abs(shift)) / max(lw, 1e-30) + abs(shift);
    let fp_max = fp_scale * t_prim;
    let seat = vt_hii_seat(q);
    if (seat.row == 0u) {
      let r = sqrt(30.0 * (max(q.params2.x, q.params2.y) + 0.25 * fp_max * fp_max)) + cone_tb;
      let by = oc + tc * dl;
      return dot(by, by) <= r * r;
    }
    let row = seat.row;
    let pc = q.params.y;
    let core = VT_YOUNG_PC / pc;
    let rl = vt_tables[row].x / pc;
    let glow2 = 30.0 * (max(core * core, max(q.params2.x, 0.2 * rl * rl)) + 0.25 * fp_max * fp_max);
    let mapped = seat.share > 0.0 && vt_tables[row + HII_MAP].z > 0.0;
    let own_r = select(0.0, hii_own(row) / pc, mapped);
    let r_own = max(sqrt(glow2), own_r) + cone_tb;
    let by = oc + tc * dl;
    if (dot(by, by) <= r_own * r_own) { return true; }
    let more = vt_tables[row + HII_GIANT_GAS];
    if (more.x > 0.0 || more.y > 0.0) {
      let giant = vt_tables[row + HII_GIANT];
      let og = ol - (q.centre + giant.xyz / pc);
      let tcg = clamp(-dot(og, dl) / vv, ta, tb);
      let tg_prim = (length(og) + k_cone * abs(shift)) / max(lw, 1e-30) + abs(shift);
      let fp_screen = max(fp_max, fp_scale * tg_prim);
      let r_gather = 1.001 * (more.y + max(more.z, 0.0)) / pc;
      let gw = giant.w / pc;
      // source: vt_hii_glow giant cloud screen cuts at 0.5 * dd / (gw^2 + 0.25 fp^2) <= 8 (4 sigma).
      let r_screen = select(0.0, 4.0 * sqrt(gw * gw + 0.25 * fp_screen * fp_screen), more.x > 0.0);
      let r_giant = max(r_gather, r_screen) + cone_tb;
      let byg = og + tcg * dl;
      if (dot(byg, byg) <= r_giant * r_giant) { return true; }
      if (mapped && more.x > 0.0 && more.y > 0.0) {
        // source: hii_chord_of spans [min(own.x, giant.x), max(own.y, giant.y)] when a ray meets both balls.
        let v_len = sqrt(vv);
        let ts_o = -dot(oc, dl) / vv;
        let ts_g = -dot(og, dl) / vv;
        let r_o = own_r + k_cone * ((length(oc) + k_cone * abs(shift) + own_r) / max(v_len - k_cone, 1e-30) + abs(shift));
        let rg_b = more.y / pc;
        let r_g = rg_b + k_cone * ((length(og) + k_cone * abs(shift) + rg_b) / max(v_len - k_cone, 1e-30) + abs(shift));
        let lo_o = oc + ts_o * dl;
        let lo_g = og + ts_g * dl;
        if (dot(lo_o, lo_o) <= r_o * r_o && dot(lo_g, lo_g) <= r_g * r_g) {
          let dt_cap = (max(r_o, r_g) + cone_tb) / max(v_len - k_cone, 1e-30);
          if (max(ts_o, ts_g) + dt_cap >= ta && min(ts_o, ts_g) - dt_cap <= tb) { return true; }
        }
      }
    }
    return false;
  }
  if (kind == VT_PRIM_CLOUD) {
    if (ta <= near) { return true; }
    let m = q.rows;
    let oc = ol - q.centre;
    let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
    let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
    let mf = sqrt(dot(m[0], m[0]) + dot(m[1], m[1]) + dot(m[2], m[2]));
    let tc = clamp(-dot(u0, v) / max(dot(v, v), 1e-30), ta, tb);
    // source: cloud_screen_meet cuts at qq <= 30 (sqrt(30) = 5.4772256).
    let r = 5.4772256 + mf * cone_tb;
    let w = u0 + tc * v;
    return dot(w, w) <= r * r;
  }
  if (kind == VT_PRIM_CLUSTER) {
    let m = q.rows;
    let oc = ol - q.centre;
    let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
    let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
    let m0 = dot(m[0], m[0]);
    let m1 = dot(m[1], m[1]);
    let m2 = dot(m[2], m[2]);
    let mf = sqrt(m0 + m1 + m2);
    let s_min = sqrt(max(min(m0, min(m1, m2)), 1e-30));
    let t_prim = (mf / s_min) * (length(oc) + k_cone * abs(shift)) / max(lw, 1e-30) + abs(shift);
    let fp_max = fp_scale * t_prim;
    let tc = clamp(-dot(u0, v) / max(dot(v, v), 1e-30), ta, tb);
    // source: vt_glow_soft widens 30 / soft = 30 * (1 + (1/12) fp^2 ||M||_F^2) = 30 + 2.5 fp^2 ||M||_F^2.
    let r = sqrt(30.0 + 2.5 * fp_max * fp_max * mf * mf) + mf * cone_tb;
    let w = u0 + tc * v;
    return dot(w, w) <= r * r;
  }
  return true;
}

fn cl_prim_range(sys: u32, node: u32) -> vec2u {
  let raw = vt_prim_range(node);
  if (raw.y == 0u || cl_texel_rays <= 1u) { return raw; }
  let key = (sys << 24u) | (node & 0xFFFFFFu);
  for (var j = 0u; j < cl_cache_nodes; j++) {
    if (cl_node_key[j] == key) { return cl_node_span[j]; }
  }
  if (cl_cache_nodes >= CL_CACHE_NODES) { return raw; }
  let idx = cl_cache_nodes;
  vt_load(sys);
  let lw = vt_local_per_world(sys);
  let ol = vt_to_local(sys, cl_mid_eye);
  let dl = vt_dir_to_local(sys, cl_mid_dir);
  let inv_f = 1.0 / max(obs.reserved0.y, 1.0);
  let shift = obs.screen_cfg.z;
  let near = obs.reserved0.z - shift;
  // source: full-resolution texel jitter spans [-1, 1]^2 around centre, half-diagonal sqrt(2) = 1.41421356.
  let k_cone = 1.41421356 * inv_f * lw;
  let fp_scale = 2.0 * inv_f * (cl_mid_dlen + 1.41421356 * inv_f) * lw;
  let nd = vt_nodes[node];
  let e = vt_edge(vt_node_level(nd));
  let rel_lo = vt_box_rel(sys, nd) - vt_dir_to_local(sys, cl_mid_eye);
  let eps = 2e-3 * e + 4e-6 * (length(ol) + e);
  // source: cube half-diagonal sqrt(3)/2 = 0.8660254.
  let t_hi = (length(rel_lo + vec3f(0.5 * e)) + 0.8660254 * e + eps + k_cone * abs(shift)) / max(lw, 1e-30);
  let pad = eps + k_cone * (t_hi + abs(shift));
  let px = abs(dl.x) < 1e-30;
  let py = abs(dl.y) < 1e-30;
  let pz = abs(dl.z) < 1e-30;
  let inv_d = vec3f(
    1.0 / select(dl.x, 1.0, px),
    1.0 / select(dl.y, 1.0, py),
    1.0 / select(dl.z, 1.0, pz),
  );
  let s0 = (rel_lo - vec3f(pad)) * inv_d;
  let s1 = (rel_lo + vec3f(e + pad)) * inv_d;
  let bx0 = select(min(s0.x, s1.x), -1e30, px);
  let by0 = select(min(s0.y, s1.y), -1e30, py);
  let bz0 = select(min(s0.z, s1.z), -1e30, pz);
  let bx1 = select(max(s0.x, s1.x), 1e30, px);
  let by1 = select(max(s0.y, s1.y), 1e30, py);
  let bz1 = select(max(s0.z, s1.z), 1e30, pz);
  var ta: f32 = max(near, max(bx0, max(by0, bz0)));
  var tb: f32 = min(1e20, min(bx1, min(by1, bz1)));
  if ((px && (rel_lo.x - pad > 0.0 || rel_lo.x + e + pad < 0.0)) ||
      (py && (rel_lo.y - pad > 0.0 || rel_lo.y + e + pad < 0.0)) ||
      (pz && (rel_lo.z - pad > 0.0 || rel_lo.z + e + pad < 0.0))) {
    tb = ta - 1.0;
  }
  if (tb < ta) {
    cl_node_key[idx] = key;
    cl_node_span[idx] = vec2u(0u);
    cl_cache_nodes = idx + 1u;
    return vec2u(0u);
  }
  let cone_tb = k_cone * max(tb + shift, 0.0);
  var count = 0u;
  for (var i = 0u; i < raw.y; i++) {
    let slot = raw.x + i;
    let q = vt_prims_buf[slot];
    let kind = q.kind_flags & 0xFFu;
    // #count cone_met
    if (!cl_cone_meets(kind, q, sys, ta, tb, near, shift, lw, ol, dl, k_cone, fp_scale, cone_tb)) {
      continue;
    }
    if (cl_cache_used + count >= CL_CACHE_CAP) {
      cl_node_key[idx] = key;
      cl_node_span[idx] = raw;
      cl_cache_nodes = idx + 1u;
      return raw;
    }
    cl_slots[CL_CACHE_BASE + cl_cache_used + count] = slot;
    count += 1u;
  }
  let res = select(vec2u(0u), vec2u(CL_TAG | (CL_CACHE_BASE + cl_cache_used), count), count > 0u);
  cl_cache_used += count;
  cl_node_key[idx] = key;
  cl_node_span[idx] = res;
  cl_cache_nodes = idx + 1u;
  return res;
}

fn cl_meets(k: u32, slot: u32, kind: u32, q: VtPrim, sys: u32, s: VtSpan, ol: vec3f, dl: vec3f, ray: VtRay, lw: f32) -> bool {
  if (kind == VT_PRIM_CAVITY) { return false; }
  let vv = max(dot(dl, dl), 1e-30);
  if (kind == VT_PRIM_SHELL) {
    let oc = vt_from_centre(sys, ray.o, q);
    let ts = -dot(oc, dl) / vv;
    let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
    let line_by = oc + ts * dl;
    if (dot(line_by, line_by) > rm_reach2(q, fp)) { return false; }
    let row = u32(q.params.x);
    let pc = q.params.y;
    let g = vt_tables[row];
    let c = vt_tables[row + SHELL_SIZE];
    let r_mean = g.x / pc;
    let hi = (g.z + (0.12 * c.y + 0.02) * g.x) / pc + 2.0 * fp;
    let tc = clamp(ts, s.t0, s.t1);
    let seg_by = oc + tc * dl;
    return dot(seg_by, seg_by) <= max(10.0 * r_mean * r_mean + 7.5 * fp * fp, hi * hi);
  }
  if (kind == VT_PRIM_PN) {
    // source: pn_glow cuts on the line at dd <= q.params.z^2 + 7.5 fp^2 and spans max(grid^2, 10 rms^2) + 7.5 fp^2.
    let oc = vt_from_centre(sys, ray.o, q);
    let ts = -dot(oc, dl) / vv;
    let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
    let line_by = oc + ts * dl;
    if (dot(line_by, line_by) > q.params.z * q.params.z + 7.5 * fp * fp) { return false; }
    let g = vt_tables[u32(q.params.x) + PN_SIZE];
    let pc = q.params.y;
    let rg = max(q.params.z, max(g.x, g.z) / pc);
    let rms = g.y / pc;
    let tc = clamp(ts, s.t0, s.t1);
    let by = oc + tc * dl;
    return dot(by, by) <= max(rg * rg, 10.0 * rms * rms) + 7.5 * fp * fp + 1e-9;
  }
  if (kind == VT_PRIM_SUM) {
    let oc = ol - q.centre;
    let ts = -dot(oc, dl) / vv;
    let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
    let tc = clamp(ts, s.t0, s.t1);
    let by = oc + tc * dl;
    return dot(by, by) <= 30.0 * (max(q.params.x, q.params.y) + 0.25 * fp * fp);
  }
  if (kind == VT_PRIM_CLOUD) {
    let m = q.rows;
    let oc = ol - q.centre;
    let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
    let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
    let mv = max(dot(v, v), 1e-30);
    let ts = -dot(u0, v) / mv;
    let at = max(ts, ray.t0);
    if (at < s.t0 || at >= s.t1) { return false; }
    let wq = u0 + ts * v;
    return dot(wq, wq) <= 30.0;
  }
  if (kind == VT_PRIM_CLUSTER) {
    let m = q.rows;
    let oc = ol - q.centre;
    let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
    let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
    let mv = max(dot(v, v), 1e-30);
    let ts = -dot(u0, v) / mv;
    let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
    let soft = vt_glow_soft(m, fp);
    let wq = u0 + ts * v;
    let qq = dot(wq, wq) * soft;
    if (qq > 30.0) { return false; }
    let reach = sqrt(30.0 - qq) / sqrt(mv);
    return ts + reach > s.t0 && ts - reach < s.t1;
  }
  if (kind != VT_PRIM_HII) { return true; }
  let oc = ol - q.centre;
  let ts = -dot(oc, dl) / vv;
  let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
  let soft = 0.25 * fp * fp;
  let seat = vt_hii_seat(q);
  if (seat.row == 0u) {
    let tc = clamp(ts, s.t0, s.t1);
    let by = oc + tc * dl;
    return dot(by, by) <= 30.0 * (max(q.params2.x, q.params2.y) + soft);
  }
  let row = seat.row;
  let pc = q.params.y;
  let more = vt_tables[row + HII_GIANT_GAS];
  if (seat.share > 0.0) {
    if (vt_tables[row + HII_MAP].z > 0.0) {
      let chord = hii_chord_of(row, oc * pc, dl * pc);
      if (min(s.t1, chord.y) > max(s.t0, chord.x)) {
        cl_front[k] = cl_push_list(cl_front[k], CL_FRONT_BASE + k * CL_LIST_CAP, CL_LIST_CAP, slot);
      }
    }
    if (k == 0u && more.x <= 0.0 && more.y > 0.0) {
      let giant = vt_tables[row + HII_GIANT];
      let og = ol - (q.centre + giant.xyz / pc);
      let ng = og + clamp(-dot(og, dl) / vv, s.t0, s.t1) * dl;
      let far = (more.y + more.z) / pc;
      if (dot(ng, ng) <= far * far * 1.0002) {
        cl_gather = cl_push_list(cl_gather, CL_GATHER_BASE, CL_LIST_CAP, slot);
      }
    }
  }
  let tc = clamp(ts, s.t0, s.t1);
  let by = oc + tc * dl;
  let core = VT_YOUNG_PC / pc;
  let rl = vt_tables[row].x / pc;
  let s2 = max(core * core, max(q.params2.x, 0.2 * rl * rl)) + soft;
  if (dot(by, by) <= 30.0 * s2) { return true; }
  if (more.x > 0.0) {
    let giant = vt_tables[row + HII_GIANT] / pc;
    let og = oc - giant.xyz;
    let tg = -dot(og, dl) / vv;
    if (tg >= s.t0 && tg < s.t1) {
      let ng = og + tg * dl;
      if (dot(ng, ng) <= 16.0 * (giant.w * giant.w + soft)) { return true; }
    }
  }
  return false;
}

fn cl_span_begin(nh: u32, hits: ptr<function, VtMarchHits>) {
  cl_nh = nh;
  cl_wisp_glows = 0u;
  for (var i = 0u; i < (*hits).glows; i++) {
    let tag = (*hits).glow[i].tag;
    if (tag >= VT_GLOW_HII && tag != VT_GLOW_YOUNG) {
      cl_wisp_glows = 1u;
      break;
    }
  }
}

fn cl_march_end() {
  cl_nh = 0u;
  cl_wisp_glows = 0u;
}

fn cl_star_span(eye: vec3f, dir: vec3f, d_len: f32, begin: f32, end: f32, tau: f32, jitter: f32) -> Light {
  if (end <= begin) { return l_zero(); }
  let fp_rate = 2.0 * d_len / obs.reserved0.y;
  var j = l_zero();
  var t: f32 = begin + 0.0;
  for (var i = 0u; i < DV_MAX_GAP && t < end; i++) {
    let fp = max(t + obs.screen_cfg.z, 0.0) * fp_rate;
    let step = max(2.0 * occ_grow(tau) * dv_level_w(eye + dir * t) / d_len, fp / d_len) * u_acc.cfg.y;
    let dt = min(step, end - t);
    let tm = t + jitter * dt;
    j += star_emis(eye + dir * tm, max(fp, u_acc.cfg.x * dt * d_len)) * (dt * d_len);
    t += dt;
  }
  return j;
}

fn cl_try_blocks(
  span: VtSpan, ray: VtRay, eye: vec3f, dir: vec3f, d_len: f32,
  k_hi: f32, dust_on: f32, stars_on: bool, steps: ptr<function, u32>,
) -> bool {
  var empty = true;
  for (var k = 0u; k < span.n; k++) {
    let nd = vt_nodes[span.node[k]];
    let has_cav = nd.prims != 0u && (vt_prims_buf[nd.prims & 0xFFFFFu].kind_flags & 0xFFu) == VT_PRIM_CAVITY;
    if ((nd.dust & VT_EMPTY) == 0u || has_cav) { empty = false; break; }
  }
  if (empty) { return true; }
  if (!ks_span_can_bound(span, ray, d_len)) { return false; }
  let b0 = vt_subspan_bound(span, ray, span.t0, span.t1, k_hi, dust_on);
  let n0 = vt_block_count(b0, k_hi, dust_on, stars_on);
  if (n0 == 0u) { return true; }
  if (n0 > 8u) { return false; }
  let d_scale = k_hi * max(dust_on, 1.0);
  let pure_halo = b0.tau_disc * d_scale < DV_NO_DISC && (!stars_on || b0.neb_max < DV_NO_DISC);
  let sub_dt = (span.t1 - span.t0) / f32(n0);
  for (var s = 0u; s < n0; s++) {
    var ta: f32 = span.t0 + f32(s) * sub_dt;
    let sb = select(span.t0 + f32(s + 1u) * sub_dt, span.t1, s + 1u == n0);
    loop {
      if (*steps >= DV_MAX_STEPS) { break; }
      let tb = min(sb, sg_next(ta));
      *steps = *steps + 1u;
      // #count cl_block
      let c = vt_block_column_dense(span, ray, ta, tb, pure_halo);
      let light = dv_col_light(stars_on);
      if (c > 0.0 || l_any(light)) {
        if (stars_on && m_cursor < min(ta, m_far)) {
          m_emis += star_gap(eye, dir, d_len, m_cursor, min(ta, m_far), m_tau, m_jit);
          m_cursor = min(ta, m_far);
        }
        var star_int = l_zero();
        if (stars_on && m_cursor < min(tb, m_far)) {
          star_int = cl_star_span(eye, dir, d_len, m_cursor, min(tb, m_far), m_tau, m_jit);
          m_cursor = min(tb, m_far);
        }
        let total = light + star_int;
        var detail = 1.0;
        if (DV_SEGMENTED) {
          detail = 1.0 - min(1.0, dv_lum(l_show(star_int)) / max(dv_lum(l_show(total)), 1e-30));
        }
        m_interval(ta, tb, c * dust_on, total, dv_col_t(select(ta, 0.5 * (ta + tb), DV_SEGMENTED)), true, detail);
      }
      ta = tb + 0.0;
      if (!DV_SEGMENTED || !(ta < sb)) { break; }
    }
    if (*steps >= DV_MAX_STEPS) { break; }
  }
  return true;
}

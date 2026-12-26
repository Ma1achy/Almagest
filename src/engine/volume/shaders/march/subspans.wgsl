// Bounds of a piece of a span, and the blocks that need no samples. Part of dust-volume-march.wgsl.
// Verify node n0 and reachable coarser ancestors (>= lv_min plus one blend parent)
// are resident, VT_BOUNDED and cavity-free; return (ok, halo_lo, halo_hi).
fn vt_halo_chain(sys: u32, n0: u32, lv_min: i32) -> vec3f {
  var cur = n0;
  var h_lo = 1e30;
  var h_hi = 0.0;
  var extra = false;
  for (var i = 0; i < 8 && cur != VT_NONE; i++) {
    let nd = vt_nodes[cur];
    let has_cav = nd.prims != 0u &&
      (vt_prims_buf[nd.prims & 0xFFFFFu].kind_flags & 0xFFu) == VT_PRIM_CAVITY;
    if ((nd.dust & VT_BOUNDED) == 0u || (nd.dust & VT_RESIDENT) == 0u ||
        (nd.dust & VT_SLOT_MASK) == VT_NO_SLOT || has_cav) {
      return vec3f(0.0);
    }
    let hb = unpack2x16float(nd.stats) * nd.scale_dust;
    h_lo = min(h_lo, hb.x);
    h_hi = max(h_hi, hb.y);
    let lv = vt_node_level(nd);
    if (extra || lv < lv_min) { break; }
    if (lv == lv_min) { extra = true; }
    let up = vt_node_parent(nd);
    if (up == VT_NO_PARENT) { break; }
    cur = up;
  }
  return vec3f(1.0, min(h_lo, h_hi), h_hi);
}

struct VtSubBound { tau_disc: f32, tau_halo: f32, tau_halo_var: f32, halo_len: f32, xy_len: f32, neb_max: f32, d_max: f32, smooth_disc: bool }

fn vt_subspan_bound(span: VtSpan, ray: VtRay, ta: f32, tb: f32, k_hi: f32, dust_on: f32) -> VtSubBound {
  var tau_disc = 0.0;
  var tau_halo = 0.0;
  var tau_halo_var = 0.0;
  var halo_len = 0.0;
  var xy_len = 0.0;
  var neb_max = 0.0;
  var smooth_disc = true;
  let d_scale = k_hi * max(dust_on, 1.0);
  for (var k = 0u; k < span.n; k++) {
    let sys = span.sys[k];
    let nd = vt_nodes[span.node[k]];
    let lw = vt_local_per_world(sys);
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    let dl_len = length(dl);
    let len_loc = (tb - ta) * dl_len;
    let za = ol.z + dl.z * ta;
    let zb = ol.z + dl.z * tb;
    let z_lo = min(za, zb);
    let z_hi = max(za, zb);
    let dz = abs(zb - za);
    let c_fast = bitcast<f32>(nd.star);
    let c_slow = nd.scale_star;
    let c_young = bitcast<f32>(nd.emis);
    if (c_fast > 0.0 || c_slow > 0.0 || c_young > 0.0) {
      let z0 = unpack2x16float(nd.stars);
      let d_min = max(0.0, max(z_lo - z0.y, z0.x - z_hi));
      let hh = unpack2x16float(nd.curv);
      let h_dig = vt_tables[vt_systems[sys].tables.x + VT_SYS_DIG].x;
      let fpl_min = max(span_fp(ray, ta), vt_frame.pix.y) * lw;
      let phi_max = vt_phi_max(sys, fpl_min);
      if (phi_max > 1.0) { smooth_disc = false; }
      xy_len = max(xy_len, (tb - ta) * length(dl.xy));
      var k_fast_int: f32;
      var k_slow_int: f32;
      var dig_int: f32;
      if (d_min > 0.0) {
        k_fast_int = c_fast * exp(-d_min / hh.x) * vt_phi1(dz / hh.x) * len_loc;
        k_slow_int = c_slow * exp(-d_min / hh.y) * vt_phi1(dz / hh.y) * len_loc;
        dig_int = c_young * (0.505 / h_dig) * exp(-d_min / h_dig) * vt_phi1(dz / h_dig) * len_loc * lw * lw;
      } else {
        k_fast_int = c_fast * 0.25 * len_loc;
        k_slow_int = c_slow * len_loc;
        dig_int = c_young * (0.505 / h_dig) * len_loc * lw * lw;
      }
      tau_disc += (k_fast_int + k_slow_int) * phi_max * vt_afar_most(sys);
      let h_h2_ub = 1.813799364 * hh.x;
      let hii_peak = select(1e6, 0.243 / d_min, d_min > 1e-4);
      let hii_int = c_young * hii_peak * exp(-0.25 * (d_min / h_h2_ub) * (d_min / h_h2_ub)) * len_loc * lw * lw;
      neb_max += hii_int + dig_int;
    }
    let hc = vt_halo_chord(sys, ol, dl);
    let ha = max(ta, hc.x);
    let hb = min(tb, hc.y);
    if (hb > ha) {
      let fp_end = span_fp(ray, hb);
      let fpl_max = max(max(fp_end, u_acc.cfg.x * min((hb - ha) * length(ray.d), max(fp_end, 0.35))), vt_frame.pix.y) * lw;
      let lv_min = i32(floor(vt_level(fpl_max, sys)));
      let ch = vt_halo_chain(sys, span.node[k], lv_min);
      if (ch.x == 0.0) { return VtSubBound(1e30, 1e30, 1e30, 1e30, 1e30, 1e30, 1e30, false); }
      if (ch.z > 0.0) {
        let hmean = vt_halo_mean_exp(sys, ol.z + dl.z * ha, ol.z + dl.z * hb);
        let lh = (hb - ha) * dl_len;
        tau_halo += ch.z * hmean * lh;
        tau_halo_var += max(ch.z - ch.y, 0.0) * hmean * lh;
        halo_len = max(halo_len, lh);
      }
    }
  }
  return VtSubBound(tau_disc, tau_halo, tau_halo_var, halo_len, xy_len, neb_max, (tau_disc + tau_halo) * d_scale, smooth_disc);
}

fn vt_block_count(b: VtSubBound, k_hi: f32, dust_on: f32, stars_on: bool) -> u32 {
  let d_scale = k_hi * max(dust_on, 1.0);
  if (b.tau_disc == 0.0 && b.tau_halo == 0.0 && (!stars_on || b.neb_max == 0.0)) { return 0u; }
  if (b.d_max < DV_TRANSPARENT) { return 1u; }
  let d_disc = b.tau_disc * d_scale;
  if (d_disc >= DV_TRANSPARENT) {
    if (!b.smooth_disc || b.d_max > 0.06) { return 99u; }
    let n_em = ceil(b.d_max / 0.01);
    let n_xy = ceil(b.xy_len / 0.35);
    let n_curv = b.halo_len * sqrt(160.0 * b.tau_halo_var * d_scale);
    return u32(max(1.0, ceil(max(max(n_em, n_xy), n_curv))));
  }
  let d_halo = b.tau_halo * d_scale;
  let n_em = ceil(d_halo / 0.015);
  let n_curv = b.halo_len * sqrt(160.0 * b.tau_halo_var * d_scale);
  return u32(max(1.0, ceil(max(n_em, n_curv))));
}

fn ks_span_can_bound(span: VtSpan, ray: VtRay, d_len: f32) -> bool {
  let len = span.t1 - span.t0;
  for (var k = 0u; k < span.n; k++) {
    let sys_k = span.sys[k];
    let nd_k = vt_nodes[span.node[k]];
    let lw_k = vt_local_per_world(sys_k);
    let fp_end = span_fp(ray, span.t1);
    let fpl_max = max(max(fp_end, u_acc.cfg.x * min(len * d_len, max(fp_end, 0.35))), vt_frame.pix.y) * lw_k;
    if ((bitcast<f32>(nd_k.star) > 0.0 || nd_k.scale_star > 0.0 || bitcast<f32>(nd_k.emis) > 0.0) &&
        fpl_max > VT_BOUND_FP) { return false; }
    let lv_min = i32(floor(vt_level(fpl_max, sys_k)));
    if (vt_halo_chain(sys_k, span.node[k], lv_min).x == 0.0) { return false; }
  }
  return true;
}

fn ks_emit_block(tile_wg: u32, li: u32, g: KsGeom, span: VtSpan, ray: VtRay, ta: f32, tb: f32, pure_halo: bool, dust_on: f32) {
  // #count block
  let c = vt_block_column_dense(span, ray, ta, tb, pure_halo);
  let add = dv_col_light(g.stars_on);
  let tm = dv_col_t(ta + g.jit_x * (tb - ta));
  if (c > 0.0 || l_any(add)) {
    let dtau = c * dust_on;
    if (m_cursor < min(ta, m_far)) {
      m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(ta, m_far), m_tau, g.jit_x);
      m_cursor = min(ta, m_far);
    }
    if (m_cursor < min(tb, m_far)) {
      let sg = ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(tb, m_far), m_tau, g.jit_x);
      m_emis += l_mul(sg, l_self(l_ext(), dtau, l_attn(l_ext(), dtau, 60.0)));
      m_cursor = min(tb, m_far);
    }
    ks_interval(tile_wg, li, ta, tb, dtau, add, tm);
  }
}

fn ks_emit_blocks(tile_wg: u32, li: u32, g: KsGeom, span: VtSpan, ray: VtRay, ta: f32, tb: f32, n_sub: u32, pure_halo: bool, dust_on: f32) {
  let dt = (tb - ta) / f32(n_sub);
  for (var s = 0u; s < n_sub; s++) {
    let u0 = ta + f32(s) * dt;
    let u1 = select(u0 + dt, tb, s + 1u == n_sub);
    ks_emit_block(tile_wg, li, g, span, ray, u0, u1, pure_halo, dust_on);
  }
}

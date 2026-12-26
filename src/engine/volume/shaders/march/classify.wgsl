// Which kernel a tile goes to (ks_classify). Part of dust-volume-march.wgsl.
// Multi-system octree scan for classification only (no sampling, no vt_stats).
fn ks_classify_multi(g: KsGeom, k_hi: f32, dust_on: f32) -> u32 {
  let ray = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
  var n_inst = 0u;
  var inst = array<u32, 4>(0u, 0u, 0u, 0u);
  var t_in = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
  var t_out = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
  var node = array<u32, 4>(VT_NONE, VT_NONE, VT_NONE, VT_NONE);
  var t_exit = array<f32, 4>(-1e30, -1e30, -1e30, -1e30);
  var reach = 0.0;
  let ns = vt_frame.epoch.z;
  for (var s = 0u; s < ns; s++) {
    let tt = vt_slab(s, ray.o, ray.d);
    let a = max(tt.x, ray.t0);
    let b = min(tt.y, ray.t1);
    if (!(b > a) || n_inst == 4u) { continue; }
    var j = n_inst;
    while (j > 0u) {
      if (!(t_in[j - 1u] > a)) { break; }
      inst[j] = inst[j - 1u]; t_in[j] = t_in[j - 1u]; t_out[j] = t_out[j - 1u];
      j -= 1u;
    }
    inst[j] = s; t_in[j] = a; t_out[j] = b;
    n_inst += 1u;
    reach = max(reach, length(vt_to_local(s, ray.o)) / max(length(vt_dir_to_local(s, ray.d)), 1e-30));
  }
  var t = ray.t0;
  var any_dense = false;
  for (var it = 0; it < 256; it++) {
    if (t >= ray.t1) { break; }
    var t1 = ray.t1;
    var any_ahead = false;
    var all_empty = true;
    var sn = 0u;
    var sys0 = 0u;
    var node0 = VT_NONE;
    var sp_sys = vec4u(0u);
    var sp_node = vec4u(VT_NONE);
    let tq = t + vt_nudge(t, reach);
    let fp = ray.fp0 + ray.fp_rate * tq;
    for (var k = 0u; k < n_inst; k++) {
      if (t_out[k] <= t) { continue; }
      any_ahead = true;
      if (t_in[k] > t) { t1 = min(t1, t_in[k]); continue; }
      let sys = inst[k];
      let ol = vt_to_local(sys, ray.o);
      let dl = vt_dir_to_local(sys, ray.d);
      if (node[k] == VT_NONE || t >= t_exit[k]) {
        let lev = i32(floor(vt_level(fp * vt_local_per_world(sys), sys)));
        let at = vt_enter(sys, node[k], ol, dl, tq, lev);
        let n = at.node;
        node[k] = n;
        if (n == VT_NONE) {
          t_exit[k] = min(t_out[k], tq + vt_edge(vt_systems[sys].root_lo.w) / max(length(dl), 1e-30));
        } else {
          t_exit[k] = min(at.t_exit, t_out[k]);
        }
      }
      t1 = min(t1, t_exit[k]);
      let n = node[k];
      if (n == VT_NONE || sn == VT_MAX_OVERLAP) { continue; }
      if (sn == 0u) { sys0 = sys; node0 = n; }
      sp_sys[sn] = sys;
      sp_node[sn] = n;
      sn += 1u;
      let nd = vt_nodes[n];
      if ((nd.dust & VT_EMPTY) == 0u || nd.prims != 0u) { all_empty = false; }
    }
    let st1 = max(t1, tq);
    if (!any_ahead) { break; }
    if (sn > 0u && !all_empty) {
      for (var k = 0u; k < sn; k++) {
        let sk = sp_sys[k];
        let asks = ks_node_asks(sp_node[k], vt_to_local(sk, ray.o), vt_dir_to_local(sk, ray.d), ray.t0, t, st1, ray.fp0, ray.fp_rate, vt_local_per_world(sk));
        if (asks == KS_ASKS_PRIM) { return 4u; }
        if (asks == KS_ASKS_SCREENS) { any_dense = true; }
      }
      if (!any_dense) {
        var cspan: VtSpan;
        cspan.t0 = t; cspan.t1 = st1; cspan.n = sn;
        for (var k = 0u; k < sn; k++) { cspan.sys[k] = sp_sys[k]; cspan.node[k] = sp_node[k]; }
        var light_ok = false;
        if (ks_span_can_bound(cspan, ray, g.d_len)) {
          let b0 = vt_subspan_bound(cspan, ray, t, st1, k_hi, dust_on);
          if (vt_block_count(b0, k_hi, dust_on, g.stars_on) <= 8u) { light_ok = true; }
        } else if (sn == 1u) {
          let nd0 = vt_nodes[node0];
          let owner = nd0.dust & VT_SLOT_MASK;
          let kmax = unpack2x16float(nd0.kappa).y * vt_local_per_world(sys0);
          if (owner != VT_NO_SLOT && kmax * (st1 - t) * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
            light_ok = true;
          }
        }
        if (!light_ok) { any_dense = true; }
      }
    }
    t = st1;
  }
  return select(1u, 3u, any_dense);
}

// A tile runs the kernel of its most demanding pixel. ks_dense1 walks one
// system a ray, so a light pixel that crosses several moves a dense tile to
// ks_denseN. Bits 0..4: the pixels' classes; bit 5: a ray crosses several.
fn ks_pixel_bits(cls: u32, n_hit: u32) -> u32 { return (1u << cls) | select(0u, 32u, n_hit > 1u); }
fn ks_tile_class(bits: u32) -> u32 {
  let m = firstLeadingBit(bits & 31u);
  return select(m, 3u, m == 2u && (bits & 32u) != 0u);
}

// Single tile classification pass (16x2 tiles, zero atomics).
@compute @workgroup_size(16, 2, 1)
fn ks_classify(
  @builtin(global_invocation_id) local_gid: vec3<u32>,
  @builtin(workgroup_id) wg_id: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let gx = (band.w + 15u) / 16u;
  let gy = (band.y + 1u) / 2u;
  if (wg_id.x == 0u && wg_id.y == 0u && li == 0u) {
    ks.pad[0] = gx * gy;
    ks.pad[1] = band.z;
  }
  let gid = vec2<u32>(local_gid.x, local_gid.y + band.x);
  let dims = textureDimensions(out_t);
  let valid = local_gid.x < band.w && local_gid.y < band.y && gid.x < dims.x && gid.y < dims.y;
  var cls = 0u;
  var n_hit = 0u;
  if (valid) {
    let n = u32(clips[0].cfg.x);
    if (clips[0].cfg.y <= 0.5 || n == 0u || ks_hidden(gid)) {
      ks_write_empty(gid);
    } else {
      let g = ks_ray_geom_basic(gid);
      var c_cur = 1e20;
      var c_far = -1e20;
      for (var i = 0u; i < u32(clips[0].cfg.z); i++) {
        let c = star_chord(i, g.eye, g.dir);
        let t0 = max(g.near, c.x);
        if (c.y > t0) { c_cur = min(c_cur, t0); c_far = max(c_far, c.y); }
      }
      if (!g.stars_on) { c_cur = c_far; }
      let dust_on = obs.flux_cfg.w;
      let walk = vt_frame.epoch.z > 0u && (g.stars_on || dust_on > 0.0 || obs.counts_pad.z == 2u);
      if (!walk) {
        if (c_cur < c_far) { cls = 1u; } else { ks_write_empty(gid); }
      } else {
        var hit_sys = 0u;
        var hit_a = 0.0;
        var hit_b = 0.0;
        let ns = vt_frame.epoch.z;
        for (var s = 0u; s < ns; s++) {
          let tt = vt_slab(s, g.eye, g.dir);
          let a = max(tt.x, g.near);
          let b = min(tt.y, 1e20);
          if (b > a) {
            n_hit += 1u;
            hit_sys = s;
            hit_a = a;
            hit_b = b;
          }
        }
        if (n_hit == 0u) {
          if (c_cur < c_far) { cls = 1u; } else { ks_write_empty(gid); }
        } else {
          let k_hi = dv_step_k(l_ext_most());
          if (n_hit == 1u) {
            let ol = vt_to_local(hit_sys, g.eye);
            let dl = vt_dir_to_local(hit_sys, g.dir);
            let lw = vt_local_per_world(hit_sys);
            let dl_len = max(length(dl), 1e-30);
            let reach = length(ol) / dl_len;
            var t = select(hit_a, max(hit_a, g.near + vt_nudge(g.near, reach)), hit_a > g.near);
            var c_node = VT_NONE;
            var any_prims = false;
            var any_screens = false;
            var any_dense = false;
            for (var it = 0; it < 256; it++) {
              if (t >= hit_b) { break; }
              let tq = t + vt_nudge(t, reach);
              let fp = g.fp0 + g.fp_rate * tq;
              let lev = i32(floor(vt_level(fp * lw, hit_sys)));
              let at = vt_enter(hit_sys, c_node, ol, dl, tq, lev);
              c_node = at.node;
              var t_ex: f32;
              if (c_node == VT_NONE) {
                t_ex = min(hit_b, tq + vt_edge(vt_systems[hit_sys].root_lo.w) / dl_len);
              } else {
                t_ex = min(at.t_exit, hit_b);
              }
              let t1 = max(t_ex, tq);
              if (c_node != VT_NONE) {
                let nd = vt_nodes[c_node];
                if ((nd.dust & VT_EMPTY) == 0u || nd.prims != 0u) {
                  let asks = ks_node_asks(c_node, ol, dl, g.near, t, t1, g.fp0, g.fp_rate, lw);
                  if (asks == KS_ASKS_PRIM) { any_prims = true; break; }
                  any_screens = any_screens || asks == KS_ASKS_SCREENS;
                  if (!any_dense) {
                    let owner = nd.dust & VT_SLOT_MASK;
                    let kmax = unpack2x16float(nd.kappa).y * lw;
                    var light_ok = owner != VT_NO_SLOT && kmax * (t1 - t) * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT;
                    if (!light_ok && (nd.dust & VT_BOUNDED) != 0u) {
                      let ray1 = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
                      var cspan: VtSpan;
                      cspan.t0 = t; cspan.t1 = t1; cspan.n = 1u; cspan.sys[0] = hit_sys; cspan.node[0] = c_node;
                      if (ks_span_can_bound(cspan, ray1, g.d_len)) {
                        let b0 = vt_subspan_bound(cspan, ray1, t, t1, k_hi, dust_on);
                        if (vt_block_count(b0, k_hi, dust_on, g.stars_on) <= 8u) { light_ok = true; }
                      }
                    }
                    if (!light_ok) { any_dense = true; }
                  }
                }
              }
              t = t1;
            }
            if (any_prims) { cls = 4u; }
            else if (any_screens) { cls = 3u; }
            else if (any_dense) { cls = 2u; }
            else { cls = 1u; }
          } else {
            cls = ks_classify_multi(g, k_hi, dust_on);
          }
        }
      }
    }
  }
  // #place ray_class
  // #count ray_classed
  ks_wg_cls[li] = ks_pixel_bits(cls, n_hit);
  workgroupBarrier();
  if (li == 0u) {
    var bits = 0u;
    for (var i = 0u; i < 32u; i++) { bits |= ks_wg_cls[i]; }
    ks.data[wg_id.y * gx + wg_id.x] = ks_tile_class(bits);
  }
}

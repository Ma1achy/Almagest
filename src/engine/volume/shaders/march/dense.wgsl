// Tiles in dense dust, of one galaxy without prims (ks_dense1), of several or with clouds or other screens before it (ks_denseN). Part of dust-volume-march.wgsl.
// Queue 1 (HOT): single-system dense dust tiles that meet no prim but a cavity (intact 16x2 screen tiles).
// 100% scalar cursor (zero VtCursor/VtSpan/VtMarchHits/m_cross/knots/u_dust_field/
// vt_prims_march).
@compute @workgroup_size(16, 2, 1)
fn ks_dense1(
  @builtin(workgroup_id) wg_id: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let gid = ks_tile_gid(1u, wg_id.x, lid.xy);
  let dims = textureDimensions(out_t);
  if (gid.x >= band.w || gid.y >= band.x + band.y || gid.x >= dims.x || gid.y >= dims.y) { return; }
  if (clips[0].cfg.y <= 0.5 || u32(clips[0].cfg.x) == 0u) { return; }
  let tile_id = ks_tile_id(1u, wg_id.x);
  // #part dense1_aim
  let g = ks_ray_geom(gid);
  // #end dense1_aim
  var found = false;
  var sys = 0u;
  var t_in = 0.0;
  var t_out = 0.0;
  let ns = vt_frame.epoch.z;
  for (var s = 0u; s < ns; s++) {
    let tt = vt_slab(s, g.eye, g.dir);
    let a = max(tt.x, g.near);
    let b = min(tt.y, 1e20);
    if (b > a) { found = true; sys = s; t_in = a; t_out = b; break; }
  }
  var steps = 0u;
  var left = 0.0;
  if (!found) {
    if (m_cursor >= m_far) { return; }
  } else {
    let ol = vt_to_local(sys, g.eye);
    let dl = vt_dir_to_local(sys, g.dir);
    let lw = vt_local_per_world(sys);
    let dl_len = max(length(dl), 1e-30);
    let reach = length(ol) / dl_len;
    m_enter(sys);
    let k_hi = dv_step_k(l_ext_most());
    let dust_on = obs.flux_cfg.w;
    let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on) | select(0u, VT_HI, g.stars_on && vt_tables[VT_FRAME_STEPS].y > 0.0);
    let inv_dlen = 1.0 / g.d_len;
    world_direction = g.dir;
    var t_cur = select(t_in, max(t_in, g.near + vt_nudge(g.near, reach)), t_in > g.near);
    var c_node = VT_NONE;
    for (var it = 0u; ; it++) {
      if (t_cur >= t_out || steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
      // #part dense1_cut
      if (it >= KS_MAX_SPANS) { atomicAdd(&vt_stats.single_cut, 1u); break; }
      // #end dense1_cut
      if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicMax(&vt_stats.most_single, it + 1u); }
      let tq = t_cur + vt_nudge(t_cur, reach);
      let fp_q = g.fp0 + g.fp_rate * tq;
      let lev = i32(floor(vt_level(fp_q * lw, sys)));
      let at = vt_enter(sys, c_node, ol, dl, tq, lev);
      c_node = at.node;
      var t_ex: f32;
      if (c_node == VT_NONE) {
        t_ex = min(t_out, tq + vt_edge(vt_systems[sys].root_lo.w) / dl_len);
      } else {
        t_ex = min(at.t_exit, t_out);
      }
      let s_t0 = t_cur;
      let s_t1 = max(t_ex, tq);
      t_cur = s_t1;
      if (c_node == VT_NONE) { continue; }
      // #count dense1_cell
      let page = vt_nodes[c_node];
      if ((page.dust & VT_EMPTY) != 0u && page.prims == 0u) { continue; }
      if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.spans, 1u); }
      let owner = page.dust & VT_SLOT_MASK;
      if (m_lvl < 0 && owner != VT_NO_SLOT) {
        m_lvl = max(vt_node_level(page) - vt_systems[sys].root_lo.w, 0);
      }
      let len = s_t1 - s_t0;
      let kmax = unpack2x16float(page.kappa).y * lw;
      if (owner != VT_NO_SLOT && kmax * len * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
        steps += 1u;
        // #count dense1_column
        let c = vt_sheet_column_dense1(sys, c_node, g.eye, g.dir, g.fp0, g.fp_rate, s_t0, s_t1, g.jit_x);
        let light = dv_col_light(g.stars_on);
        if (c > 0.0 || l_any(light)) {
          if (m_cursor < min(s_t1, m_far)) {
            m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(s_t1, m_far), m_tau, g.jit_x);
            m_cursor = min(s_t1, m_far);
          }
          ks_interval(wg_id.x, li, s_t0, s_t1, c * dust_on, light, dv_col_t(s_t0));
        }
        continue;
      }
      if (m_cursor < min(s_t0, m_far)) {
        m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(s_t0, m_far), m_tau, g.jit_x);
      }
      m_cursor = max(m_cursor, min(s_t1, m_far));
      let pc = vt_make_page_cache(sys, page);
      var t = s_t0;
      vt_sys_row = vt_systems[sys].tables.x;
      var vert = m_sheet_step(sys, ol + dl * t, dl, max(g.fp0 + g.fp_rate * t, 0.0) * lw);
      var star = KsStar(l_zero(), t);
      let fade = ks_fade(tile_id);
      var gas = 0.0;
      var plan = 0.0;
      var part = 0.0;
      var t_step = t;
      var reads = 0u; // still to do in this step
      while (t < s_t1) {
        if (steps >= DV_MAX_STEPS) { break; }
        steps += 1u;
        let fp = max(g.fp0 + g.fp_rate * t, 0.0);
        let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t)) * ks_far_step(fade, t, gas);
        let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
        if (reads == 0u) {
          plan = dv_plan(step_t, left);
          let whole = min(plan, s_t1 - t);
          left = plan - whole;
          reads = dv_reads(vt_smooth, whole * g.d_len, fp);
          part = whole / f32(reads);
          t_step = t + whole;
        }
        reads -= 1u;
        let dt = select(part, max(t_step - t, 0.0), reads == 0u);
        // #count dense1_read
        let tm = t + g.jit_x * dt;
        let step_w = dt * g.d_len;
        let fpg = max(fp, u_acc.cfg.x * step_w);
        let pt = g.eye + g.dir * tm;
        vt_noise = ks_noise(fade, tm);
        vt_ahead = t + dt - tm;
        let ms = vt_sample_dense1(sys, c_node, pt, fpg, mask, pc);
        vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
        let kd = ms.kd;
        var add = l_zero();
        if (g.stars_on) {
          let starlight = ks_starlight(&star, g, t, dt, step_t, s_t1, fp);
          let j_gas = dv_gas_light(ms.neb, tm);
          gas = ks_gas_share(j_gas, star.j);
          add = starlight + j_gas * step_w;
        }
        if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_step_light(tm) * (kd * step_w); }
        if (kd > 0.0 || g.stars_on) {
          ks_interval(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, tm);
          if (g.k_term * m_tau > g.term_tau) { break; }
        }
        t += dt;
      }
    }
  }
  // #part dense1_rest
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
  // #end dense1_rest
    m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}

// Queue 2: multi-system prim-free dense dust tiles (antennae, minor, triple).
// Kept free of span-outside slab-splitting / block integration so it stays below
// the M3 register-occupancy cliff; certified halo/smooth-disc tiles run in ks_light.
@compute @workgroup_size(16, 2, 1)
fn ks_denseN(
  @builtin(workgroup_id) wg_id: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let gid = ks_tile_gid(2u, wg_id.x, lid.xy);
  let dims = textureDimensions(out_t);
  if (gid.x >= band.w || gid.y >= band.x + band.y || gid.x >= dims.x || gid.y >= dims.y) { return; }
  if (clips[0].cfg.y <= 0.5 || u32(clips[0].cfg.x) == 0u) { return; }
  let tile_id = ks_tile_id(2u, wg_id.x);
  // #part denseN_aim
  let g = ks_ray_geom(gid);
  // #end denseN_aim
  let k_hi = dv_step_k(l_ext_most());
  let dust_on = obs.flux_cfg.w;
  let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on) | select(0u, VT_HI, g.stars_on && vt_tables[VT_FRAME_STEPS].y > 0.0);
  let inv_dlen = 1.0 / g.d_len;
  world_direction = g.dir;
  let ray = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
  var cur = vt_begin(ray);
  if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
  var steps = 0u;
  var left = 0.0;
  var way: VtWalk;
  loop {
    if (steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
    let span = vt_walk(&cur, &way);
    if (way.done) { break; }
    m_enter(span.sys[0]);
    screens_begin(span, ray);
    let page = vt_nodes[span.node[0]];
    let owner = page.dust & VT_SLOT_MASK;
    if (m_lvl < 0 && owner != VT_NO_SLOT) {
      m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
    }
    let len = span.t1 - span.t0;
    if (screen_count == 0u && span.n == 1u && owner != VT_NO_SLOT &&
        span.kappa_max * len * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
      steps += 1u;
      // #count denseN_column
      let c = vt_sheet_column_dense1(span.sys[0], span.node[0], g.eye, g.dir, g.fp0, g.fp_rate, span.t0, span.t1, g.jit_x);
      let light = dv_col_light(g.stars_on);
      if (c > 0.0 || l_any(light)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, light, dv_col_t(span.t0));
      }
      continue;
    }
    if (m_cursor < min(span.t0, m_far)) {
      m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(span.t0, m_far), m_tau, g.jit_x);
    }
    m_cursor = max(m_cursor, min(span.t1, m_far));
    let pc = vt_make_page_cache(span.sys[0], page);
    let s_n = span.n;
    let s_sys = vec4u(span.sys[0], span.sys[1], span.sys[2], span.sys[3]);
    let s_node = vec4u(span.node[0], span.node[1], span.node[2], span.node[3]);
    let t_end = span.t1;
    var t = span.t0;
    var vert = 1e30;
    for (var k = 0u; k < s_n; k++) {
      let j = s_sys[k];
      vt_sys_row = vt_systems[j].tables.x;
      let d = vt_dir_to_local(j, g.dir);
      vert = min(vert, m_sheet_step(j, vt_to_local(j, g.eye) + d * t, d, max(g.fp0 + g.fp_rate * t, 0.0) * vt_local_per_world(j)));
    }
    var screen = 0u;
    var star = KsStar(l_zero(), t);
    let fade = ks_fade(tile_id);
    var gas = 0.0;
    var plan = 0.0;
    var part = 0.0;
    var t_step = t;
    var reads = 0u; // still to do in this step
    while (t < t_end) {
      if (steps >= DV_MAX_STEPS) { break; }
      steps += 1u;
      let fp = max(g.fp0 + g.fp_rate * t, 0.0);
      let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t)) * ks_far_step(fade, t, gas);
      let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
      if (reads == 0u) {
        plan = dv_plan(step_t, left);
        let whole = min(plan, t_end - t);
        left = plan - whole;
        reads = dv_reads(vt_smooth, whole * g.d_len, fp);
        part = whole / f32(reads);
        t_step = t + whole;
      }
      reads -= 1u;
      let dt = select(part, max(t_step - t, 0.0), reads == 0u);
      // #count denseN_read
      while (screen < screen_count && screens[screen].t < t + dt) {
        ks_screen(wg_id.x, li, screens[screen], dust_on, g.stars_on);
        screen += 1u;
      }
      let tm = t + g.jit_x * dt;
      let step_w = dt * g.d_len;
      let fpg = max(fp, u_acc.cfg.x * step_w);
      let pt = g.eye + g.dir * tm;
      vt_noise = ks_noise(fade, tm);
      vt_ahead = t + dt - tm;
      let ms = vt_sample_dense(s_n, s_sys, s_node, pt, fpg, mask, pc);
      vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
      let kd = ms.kd;
      var add = l_zero();
      if (g.stars_on) {
        let starlight = ks_starlight(&star, g, t, dt, step_t, t_end, fp);
        let j_gas = dv_gas_light(ms.neb, tm);
        gas = ks_gas_share(j_gas, star.j);
        add = starlight + j_gas * step_w;
      }
      if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_step_light(tm) * (kd * step_w); }
      if (kd > 0.0 || g.stars_on) {
        ks_interval(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, tm);
        if (g.k_term * m_tau > g.term_tau) { break; }
      }
      t += dt;
    }
    while (screen < screen_count) {
      ks_screen(wg_id.x, li, screens[screen], dust_on, g.stars_on);
      screen += 1u;
    }
  }
  // #part denseN_rest
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
  // #end denseN_rest
    m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}

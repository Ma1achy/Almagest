// Tiles with clouds, cavities and nebulae (ks_prim). Part of dust-volume-march.wgsl.
// Longest step (ray t) that follows a gathered cloud (gather.wgsl).
fn gk_span_step(sys: u32, p: vec3f, dir: vec3f) -> f32 {
  if (gk_n == 0u) { return 1e30; }
  return gk_step(vt_to_local(sys, p)) / max(length(vt_dir_to_local(sys, dir)), 1e-30);
}

// Queue 3: tiles hitting Local Bubble cavities, named clouds, H II regions, or compact clusters.
@compute @workgroup_size(16, 2, 1)
fn ks_prim(
  @builtin(workgroup_id) wg_id: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let gid = ks_tile_gid(3u, wg_id.x, lid.xy);
  let dims = textureDimensions(out_t);
  if (gid.x >= band.w || gid.y >= band.x + band.y || gid.x >= dims.x || gid.y >= dims.y) { return; }
  if (clips[0].cfg.y <= 0.5 || u32(clips[0].cfg.x) == 0u) { return; }
  let tile_id = ks_tile_id(3u, wg_id.x);
  // #part prim_aim
  let g = ks_ray_geom(gid);
  // #end prim_aim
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
  var mhits: VtMarchHits;
  var way: VtWalk;
  loop {
    if (steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
    let span = vt_walk(&cur, &way);
    if (way.done) { break; }
    m_enter(span.sys[0]);
    let len = span.t1 - span.t0;
    vt_prims_march(span, ray, &mhits);
    m_glow_begin(&mhits);
    // #flow fl_span(span);
    gk_begin(span, ray);
    let nh = select(0u, hii_begin(span, ray), g.stars_on || dust_on > 0.0);
    let np = screen_count;
    let page = vt_nodes[span.node[0]];
    let owner = page.dust & VT_SLOT_MASK;
    if (m_lvl < 0 && owner != VT_NO_SLOT) {
      m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
    }
    if (np == 0u && nh == 0u && gk_n == 0u && span.n == 1u && owner != VT_NO_SLOT &&
        span.kappa_max * len * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
      steps += 1u;
      // #count prim_column
      let col = vt_sheet_column(span, ray, span.t0, span.t1);
      let c = col.x + col.y + col.z + col.w;
      var glow = l_zero();
      if (g.stars_on) { glow = m_glow(&mhits, span.t1, 1.0); }
      let light = dv_col_light(g.stars_on);
      // #flow if (fl_n > 0u) {
      // #flow   if (m_cursor < min(span.t1, m_far)) { m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x); m_cursor = min(span.t1, m_far); }
      // #flow   if (fl_run(wg_id.x, li, span.t0, span.t1, c * dust_on, light + glow, g, dust_on)) { break; }
      // #flow   continue;
      // #flow }
      if (c > 0.0 || l_any(light)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, light + glow, dv_col_t(span.t0));
      } else if (l_any(glow)) {
        ks_interval(wg_id.x, li, span.t0, span.t1, 0.0, glow, 0.5 * (span.t0 + span.t1));
      }
      continue;
    }
    if (m_cursor < min(span.t0, m_far)) {
      m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t0, m_far), m_tau, g.jit_x);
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
      let j = s_sys[k]; vt_load(j);
      let d = vt_dir_to_local(j, g.dir);
      vert = min(vert, m_sheet_step(j, vt_to_local(j, g.eye) + d * t, d, span_fp(ray, t) * vt_local_per_world(j)));
    }
    vert = min(vert, gk_span_step(s_sys.x, g.eye + g.dir * t, g.dir));
    var hi = 0u;
    var star = KsStar(l_zero(), t);
    let fade = ks_fade(tile_id);
    var gas = 0.0;
    var plan = 0.0;
    var part = 0.0;
    var t_step = t;
    var reads = 0u; // still to do in this step
    // Steps follow the fronts of the regions on this span, and none crosses into one.
    var near_t = 1e30;
    var gap = 1e30;
    if (nh > 0u) { near_t = hii_limit(ray, t); gap = hii_ahead(t); }
    while (t < t_end) {
      if (steps >= DV_MAX_STEPS) { break; }
      steps += 1u;
      let fp = span_fp(ray, t);
      let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t)) * ks_far_step(fade, t, gas);
      let step_t = max(min(along * inv_dlen, min(vert, near_t)), fp * inv_dlen) * u_acc.cfg.y;
      if (reads == 0u) {
        plan = dv_plan(step_t, left);
        // A gap of rounding's size is none, or a step could be endlessly short at a region's edge.
        let apart = gap > 1e-6 * abs(t);
        let whole = min(min(plan, t_end - t), select(1e30, gap, apart));
        left = plan - whole;
        reads = dv_reads_by(vt_smooth, whole * g.d_len, fp, select(u_acc.cell.yz, u_acc.cfg.zw, apart));
        part = whole / f32(reads);
        t_step = t + whole;
      }
      reads -= 1u;
      let dt = select(part, max(t_step - t, 0.0), reads == 0u);
      // #count prim_read
      while (hi < np && screens[hi].t < t + dt) {
        ks_screen(wg_id.x, li, screens[hi], dust_on, g.stars_on);
        hi += 1u;
      }
      let tm = t + g.jit_x * dt;
      let step_w = dt * g.d_len;
      let fpg = max(fp, u_acc.cfg.x * step_w);
      let pt = g.eye + g.dir * tm;
      // A mapped region keeps the noise that shaped it, on each ray by itself and only inside.
      vt_noise = select(ks_noise(fade, tm), 1.0, nh > 0u && gap <= 0.0);
      vt_ahead = t + dt - tm;
      let ms = vt_sample_march(s_n, s_sys, s_node, pt, fpg, mask, pc);
      vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
      var kd = ms.kd;
      var add = l_zero();
      var near = HiiLight(l_zero(), 0.0, 1.0, l_zero());
      if (nh > 0u) {
        hii_dust = vt_phi;
        near = hii_step(ray, t, t + dt, kd);
        gap = hii_ahead(t + dt);
        near_t = hii_limit(ray, t + dt);
        kd = kd * near.keep + near.dust / max(step_w, 1e-30);
      }
      if (g.stars_on) {
        let starlight = ks_starlight(&star, g, t, dt, step_t, t_end, fp);
        let j_gas = dv_gas_light(ms.neb, tm);
        gas = ks_gas_share(j_gas, star.j);
        add = starlight + j_gas * step_w + m_glow(&mhits, t + dt, vt_wisp) + near.add + near.sca * min(dust_on, 1.0);
      }
      if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_step_light(tm) * (kd * step_w); }
      // #flow if (fl_n > 0u) {
      // #flow   if (fl_run(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, g, dust_on)) { break; }
      // #flow } else
      if (kd > 0.0 || g.stars_on) {
        ks_interval(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, tm);
        if (g.k_term * m_tau > g.term_tau) { break; }
      }
      t += dt;
    }
    while (hi < np) {
      ks_screen(wg_id.x, li, screens[hi], dust_on, g.stars_on);
      hi += 1u;
    }
  }
  // #part prim_rest
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
  // #end prim_rest
    m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}

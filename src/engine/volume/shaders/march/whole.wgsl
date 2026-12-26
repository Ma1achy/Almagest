// The undivided ray (m_march), also of pages, and its kernel (main). Part of dust-volume-march.wgsl.
// March the aimed ray between r0 and r1: every pipeline's ray but the split kernels'. Returns the steps taken.
fn m_march(xp: vec2f, r0: f32, r1: f32) -> u32 {
    let eye = m_eye; let dir = m_dir; let d_len = m_dlen;
    let shift = obs.screen_cfg.z;
    let near = obs.reserved0.z - shift;
    let column = obs.counts_pad.z == 2u && (obs.counts_pad.w & 0x100u) != 0u;
    let k_term = dv_termination_rate(l_ext_least(), column);
    let term_tau = dv_termination_tau();
    occ_k = k_term;
    let pix = 2.0 / obs.reserved0.y; // half-resolution footprint per unit range
    m_cursor=1e20;
    m_far=-1e20;
    for(var i=0u;i<u32(clips[0].cfg.z);i++){
      let c=star_chord(i,eye,dir);
      let t0=max(near,c.x);
      if(c.y>t0){m_cursor=min(m_cursor,t0);m_far=max(m_far,c.y);}
    }
    // No unresolved stars: column readbacks, a debug view, a placed system
    // (its field is zero until it has its own subtree, step 3b).
    let stars_on = !(column || clips[0].spheroid.w > 0. || (obs.counts_pad.z == 1u && obs.counts_pad.w == 6u));
    m_cursor = max(m_cursor, r0);
    m_far = min(m_far, r1);
    if (!stars_on) { m_cursor = m_far; }
    // Dust physics runs for the display with dust on and for every
    // readback (emissionNoDust keeps the dust's own light, without its
    // extinction: flux_cfg.w = 0 there).
    let dust_on = obs.flux_cfg.w;
    let walk = vt_frame.epoch.z > 0u && (stars_on || dust_on > 0.0 || obs.counts_pad.z == 2u);
    var steps = 0u;
    var left = 0.0;
    if (walk) {
      let fp_rate = d_len * pix;
      var ray = VtRay(eye, r0, dir, r1, shift * fp_rate, fp_rate, m_jit, 0.0);
      var cur = vt_begin(ray);
      let k_hi = dv_step_k(l_ext_most());
      let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, stars_on) | select(0u, VT_HI, stars_on && vt_tables[VT_FRAME_STEPS].y > 0.0);
      var mhits: VtMarchHits;
      var way: VtWalk;
      loop {
        if (steps >= DV_MAX_STEPS || k_term * m_tau > term_tau) { break; }
        let span = vt_walk(&cur, &way);
        if (way.done) { break; }
        m_enter(span.sys[0]);
        let len = span.t1 - span.t0;
        vt_prims_march(span, ray, &mhits);
        m_glow_begin(&mhits);
        gk_begin(span, ray);
        // #flow fl_span(span);
        let nh = select(0u, hii_begin(span, ray), stars_on || dust_on > 0.0);
        let np = screen_count;
        let page = vt_nodes[span.node[0]];
        let owner = page.dust & VT_SLOT_MASK;
        if (m_lvl < 0 && owner != VT_NO_SLOT) {
          m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
        }
        if (np == 0u && nh == 0u && gk_n == 0u && span.n == 1u && owner != VT_NO_SLOT &&
            span.kappa_max * len * d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
          var ta = span.t0;
          loop {
            let tb = min(span.t1, sg_next(ta));
            steps += 1u;
            let col = vt_sheet_column(span, ray, ta, tb);
            let c = col.x + col.y + col.z + col.w;
            var glow = l_zero();
            if (stars_on) { glow = m_glow(&mhits, tb, 1.0); }
            let light = dv_col_light(stars_on);
            // #flow if (fl_n > 0u) {
            // #flow   if (stars_on && m_cursor < min(tb, m_far)) { m_emis += star_gap(eye, dir, d_len, m_cursor, min(tb, m_far), m_tau, m_jit); m_cursor = min(tb, m_far); }
            // #flow   if (fl_run_m(ta, tb, c * dust_on, light + glow, span_fp(ray, ta), d_len, stars_on, dust_on, k_term, term_tau)) { break; }
            // #flow } else
            if (c > 0.0 || l_any(light)) {
              m_interval(ta, tb, c * dust_on, light + glow, dv_col_t(select(ta, 0.5 * (ta + tb), DV_SEGMENTED)), false, 1.0);
            } else if (l_any(glow)) {
              m_interval(ta, tb, 0.0, glow, 0.5 * (ta + tb), true, 1.0);
            }
            ta = tb;
            if (!DV_SEGMENTED || !(ta < span.t1) || steps >= DV_MAX_STEPS) { break; }
          }
          continue;
        }
        if (m_cursor < min(span.t0, m_far)) {
          m_emis += star_gap(eye, dir, d_len, m_cursor, min(span.t0, m_far), m_tau, m_jit);
        }
        m_cursor = max(m_cursor, min(span.t1, m_far));
        let pc = vt_make_page_cache(span.sys[0], page);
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
        vert = min(vert, gk_span_step(s_sys.x, eye + dir * t, dir));
        var hi = 0u;
        var star_end = t;
        var j_star = l_zero();
        var star_i = sg_i;
        let inv_dlen = 1.0 / d_len;
        var plan = 0.0;
        var part = 0.0;
        var t_step = t;
        var reads = 0u; // still to do in this step
        // Steps follow the fronts of the regions on this span, and none crosses into one (ks_prim).
        var near_t = 1e30;
        var gap = 1e30;
        if (nh > 0u) { near_t = hii_limit(ray, t); gap = hii_ahead(t); }
        while (t < t_end) {
          if (steps >= DV_MAX_STEPS) { break; }
          steps += 1u;
          let fp = span_fp(ray, t);
          let along = 1.4 * max(fp, dv_level_w(eye + dir * t));
          let step_t = max(min(along * inv_dlen, min(vert, near_t)), fp * inv_dlen) * u_acc.cfg.y;
          if (reads == 0u) {
            plan = dv_plan(step_t, left);
            sg_at(t);
            let apart = gap > 1e-6 * abs(t);
            let whole = min(min(min(plan, t_end - t), sg_room(t)), select(1e30, gap, apart));
            left = plan - whole;
            reads = dv_reads_by(vt_smooth, whole * d_len, fp, select(u_acc.cell.yz, u_acc.cfg.zw, apart));
            part = whole / f32(reads);
            t_step = t + whole;
          }
          reads -= 1u;
          let dt = select(part, max(t_step - t, 0.0), reads == 0u);
          while (hi < np && screens[hi].t < t + dt) {
            m_interval(screens[hi].t, screens[hi].t, screens[hi].val * dust_on, dv_hit_light(screens[hi], stars_on), screens[hi].t, true, 1.0);
            hi += 1u;
          }
          let tm = t + m_jit * dt;
          let step_w = dt * d_len;
          let fpg = max(fp, u_acc.cfg.x * step_w);
          let pt = eye + dir * tm;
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
          var stars = l_zero();
          if (DV_SEGMENTED && star_i != sg_i) { star_end = t; star_i = sg_i; } // a segment keeps its own light
          if (stars_on && t >= star_end - 1e-3 * dt) {
            let dg = min(min(plan + step_t * f32(KS_STAR_STEPS - 1u), t_end - t), sg_room(t));
            let tg = t + m_jit * dg;
            j_star = star_emis(eye + dir * tg, max(fp, u_acc.cfg.x * dg * d_len));
            star_end = t + dg;
          }
          if (stars_on) { stars = j_star; add = (stars + dv_gas_light(ms.neb, tm)) * step_w + m_glow(&mhits, t + dt, vt_wisp) + near.add + near.sca * min(dust_on, 1.0); }
          if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_step_light(tm) * (kd * step_w); }
          // #flow if (fl_n > 0u) {
          // #flow   if (fl_run_m(t, t + dt, kd * step_w * dust_on, add, fp, d_len, stars_on, dust_on, k_term, term_tau)) { break; }
          // #flow } else
          if (kd > 0.0 || stars_on) {
            var detail = 1.0;
            if (DV_SEGMENTED) { detail = 1.0 - min(1.0, dv_lum(l_show(stars)) * step_w / max(dv_lum(l_show(add)), 1e-30)); }
            m_interval(t, t + dt, kd * step_w * dust_on, add, tm, true, detail);
            if (k_term * m_tau > term_tau) { break; }
          }
          t += dt;
        }
        while (hi < np) {
          m_interval(screens[hi].t, screens[hi].t, screens[hi].val * dust_on, dv_hit_light(screens[hi], stars_on), screens[hi].t, true, 1.0);
          hi += 1u;
        }
      }
    }
    if (m_cursor < m_far && k_term * m_tau <= term_tau) {
      m_emis += star_gap(eye, dir, d_len, m_cursor, m_far, m_tau, m_jit);
    }
    // Radiance ended early. Splats behind still need the column that the
    // e^-11 march gave them, or bright stars show through the lane: carry
    // the rest up to that depth as a screen where the march stopped.
    let deep = 11.0 / max(k_term, 1e-12);
    if (k_term * m_tau > term_tau && m_tau < deep) {
      sg_dust(deep - m_tau, l_show(l_attn(l_ext(), deep - m_tau, 60.0)), m_finish);
      let k0 = m_k;
      while (m_k < DV_CROSS && deep >= m_threshold) {
        m_cross[m_k] = m_finish;
        m_k += 1u;
        m_threshold = dv_cross_level(m_k);
      }
      if (m_k > k0) {
        m_tail_m = deep - dv_cross_level(m_k - 1u);
        m_tail_c = m_tail_m * m_finish;
      } else {
        m_tail_m += deep - m_tau;
        m_tail_c += (deep - m_tau) * m_finish;
      }
      m_tau = deep;
    }
    return steps;
}

// A shallow group keeps rays at similar disc latitudes together.
// Match the march dispatch in DustVolume.encode.
@compute @workgroup_size(16, 2, 1)
fn main(@builtin(global_invocation_id) local_gid: vec3<u32>) {
  let gid = vec3<u32>(local_gid.x, local_gid.y + band.x, local_gid.z);
  let dims = textureDimensions(out_t);
  if (gid.x >= dims.x || gid.y >= dims.y) { return; }
  m_aim(vec2f(0.0), 0.0);
  dv_mom = vec3f(0.0);
  dv_ref = 0.0;
  var steps = 0u;
  var emis_scale = 0.0;
  var ka = vec4<f32>(0.0);
  var kb = vec4<f32>(0.0);
  let n = u32(clips[0].cfg.x);
  if (clips[0].cfg.y > 0.5 && n > 0u) {
    let jit = dv_jitter(gid.xy);
    let xp = vec2f(f32(gid.x) * 2.0 + 2.0 * jit.y, f32(gid.y) * 2.0 + 2.0 * jit.z);
    m_aim(xp, jit.x);
    let near = obs.reserved0.z - obs.screen_cfg.z;
    dv_ref = near;
    steps = m_march(xp, near, 1e20);
    if (steps >= DV_MAX_STEPS) { atomicAdd(&vt_stats.step_cut, 1u); }
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.rays, 1u); atomicAdd(&vt_stats.steps, steps); }
    // The deposit and the light rows are per unit source area.
    emis_scale = obs.flux_cfg.y / (m_dlen * m_dlen * m_dlen);
    m_emis *= emis_scale;
    // Depth at each knot of the column (dv_knot), interpolating the crossings.
    var knots = array<f32, 8>(0., 0., 0., 0., 0., 0., 0., 0.);
    let tail_lo = select(m_start, m_cross[max(m_k, 1u) - 1u], m_k > 0u);
    let tail_end = clamp(2.0 * m_tail_c / max(m_tail_m, 1e-20) - tail_lo, tail_lo, max(m_finish, tail_lo));
    let end = select(m_finish, tail_end, m_tail_m > 0.0);
    knots[0] = m_start;
    knots[7] = end;
    let tau = m_tau;
    let ratio = dv_knot_ratio(tau);
    for (var q = 1u; q < 7u; q++) {
      let goal = dv_knot(ratio, q);
      var lo_tau = 0.0;
      var lo_t = m_start;
      var hi_tau = tau;
      var hi_t = end;
      for (var j = 0u; j < m_k; j++) {
        let lv = dv_cross_level(j);
        if (lv <= goal) { lo_tau = lv; lo_t = m_cross[j]; }
        else { hi_tau = lv; hi_t = m_cross[j]; break; }
      }
      knots[q] = mix(lo_t, hi_t, clamp((goal - lo_tau) / max(hi_tau - lo_tau, 1e-12), 0.0, 1.0));
    }
    ka = vec4<f32>(knots[0], knots[1], knots[2], knots[3]);
    kb = vec4<f32>(knots[4], knots[5], knots[6], knots[7]);
  }
  var ot = vec4<f32>(m_tau, l_show(m_emis));
  // Level of detail view: the emission in the colour of the tree level
  // the ray first reads (grey: no content node).
  if (select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u) == 3u) {
    let lum = dv_lum(l_show(m_emis));
    ot = vec4<f32>(0.0, dv_tree_level_color(m_lvl) * lum);
  }
  let w = u_acc.jit.w;
  if (w < 1.0) {
    // Running mean of tau and emission; the depths are column-weighted, as
    // the raster blends neighbouring texels (an empty frame has no depths).
    let pt = textureLoad(last_frame, vec2<i32>(gid.xy), 2, 0);
    let wp = (1.0 - w) * pt.x;
    let wc = w * m_tau;
    let wk = wc / max(wp + wc, 1e-30);
    if (wp + wc > 0.0) {
      ka = mix(textureLoad(last_frame, vec2<i32>(gid.xy), 0, 0), ka, wk);
      kb = mix(textureLoad(last_frame, vec2<i32>(gid.xy), 1, 0), kb, wk);
    }
    ot = mix(pt, ot, w);
  }
  textureStore(out_a, vec2<i32>(gid.xy), ka);
  textureStore(out_b, vec2<i32>(gid.xy), kb);
  l_store(vec2<i32>(gid.xy), ot, m_emis);
  let m = dv_mom.yz / max(dv_mom.x, 1e-30);
  let sd = sqrt(max(m.y - m.x * m.x, 0.0));
  var depth = select(vec4f(0.0), vec4f(dv_ref + m.x, sd, dv_mom.x * emis_scale, 0.0), dv_mom.x > 0.0);
  if (obs.counts_pad.z == 1u && obs.counts_pad.w == 7u) { depth.w = f32(steps); }
  if (obs.counts_pad.z == 1u && obs.counts_pad.w == 8u) {
    depth.w = 5.0;
  }
  textureStore(out_d, vec2<i32>(gid.xy), depth);
}

fn dv_tree_level_color(l: i32) -> vec3<f32> {
  if (l < 0) { return vec3<f32>(0.6); }
  if (l == 0) { return vec3<f32>(0.22, 0.56, 1.00); }
  if (l == 1) { return vec3<f32>(0.16, 0.92, 0.48); }
  if (l == 2) { return vec3<f32>(1.00, 0.72, 0.14); }
  return vec3<f32>(0.98, 0.24, 0.88);
}

// Footprint (world units) at axial t.
fn span_fp(ray: VtRay, t: f32) -> f32 { return max(ray.fp0 + ray.fp_rate * t, 0.0); }

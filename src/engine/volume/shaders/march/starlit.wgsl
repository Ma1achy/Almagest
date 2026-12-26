// Tiles with starlight and thin dust (ks_light). Part of dust-volume-march.wgsl.
// Queue 0: light tiles (certified halo/smooth-disc blocks + outer star gaps; zero GAMER, zero prims).
@compute @workgroup_size(16, 2, 1)
fn ks_light(
  @builtin(workgroup_id) wg_id: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let gid = ks_tile_gid(0u, wg_id.x, lid.xy);
  let dims = textureDimensions(out_t);
  if (gid.x >= band.w || gid.y >= band.x + band.y || gid.x >= dims.x || gid.y >= dims.y) { return; }
  if (clips[0].cfg.y <= 0.5 || u32(clips[0].cfg.x) == 0u) { return; }
  // #part light_aim
  let g = ks_ray_geom(gid);
  // #end light_aim
  let k_hi = dv_step_k(l_ext_most());
  let dust_on = obs.flux_cfg.w;
  let d_scale = k_hi * max(dust_on, 1.0);
  var steps = 0u;
  let walk = vt_frame.epoch.z > 0u && (g.stars_on || dust_on > 0.0 || obs.counts_pad.z == 2u);
  if (walk) {
    let ray = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
    var cur = vt_begin(ray);
    if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
    var way: VtWalk;
    loop {
      if (steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
      let span = vt_walk(&cur, &way);
      if (way.done) { break; }
      m_enter(span.sys[0]);
      let page = vt_nodes[span.node[0]];
      let owner = page.dust & VT_SLOT_MASK;
      if (m_lvl < 0 && owner != VT_NO_SLOT) {
        m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
      }
      if (ks_span_can_bound(span, ray, g.d_len)) {
        let b0 = vt_subspan_bound(span, ray, span.t0, span.t1, k_hi, dust_on);
        let n0 = vt_block_count(b0, k_hi, dust_on, g.stars_on);
        if (n0 == 0u) { continue; }
        if (n0 <= 8u) {
          steps += n0;
          let ph0 = b0.tau_disc * d_scale < DV_NO_DISC && (!g.stars_on || b0.neb_max < DV_NO_DISC);
          ks_emit_blocks(wg_id.x, li, g, span, ray, span.t0, span.t1, n0, ph0, dust_on);
          continue;
        }
      }
      steps += 1u;
      // #count light_column
      let c = vt_sheet_column_dense1(span.sys[0], span.node[0], g.eye, g.dir, g.fp0, g.fp_rate, span.t0, span.t1, g.jit_x);
      let light = dv_col_light(g.stars_on);
      if (c > 0.0 || l_any(light)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, light, dv_col_t(span.t0));
      }
    }
  } else if (m_cursor >= m_far) {
    return;
  }
  // #part light_rest
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
  // #end light_rest
    m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}

// Starlight varies slowly against the dust, so one jittered point serves
// this many steps. Averaged over the jitter that is exact; interpolating
// between fixed points is not, across a thin disc.
const KS_STAR_STEPS: u32 = 2u;
// The point in use, and the ray t its share of the ray ends at.
struct KsStar { j: Light, end: f32 }
// Starlight of the step [t, t + dt]: each point weighs exactly the length it was drawn
// from. Counting steps instead gave it whatever length they had: near a sheet they
// shrink, and the error drew evenly spaced lines along the faces the rays came in by.
fn ks_starlight(s: ptr<function, KsStar>, g: KsGeom, t: f32, dt: f32, step_t: f32, t1: f32, fp: f32) -> Light {
  let e = t + dt;
  var j = (*s).j * clamp((*s).end - t, 0.0, dt);
  if (e - (*s).end > 1e-3 * dt) {
    let a = max((*s).end, t);
    let dg = min(max(step_t * f32(KS_STAR_STEPS), e - a), t1 - a);
    (*s).j = star_emis(g.eye + g.dir * (a + g.jit_x * dg), max(fp, u_acc.cfg.x * dg * g.d_len));
    (*s).end = a + dg;
    j += (*s).j * (e - a);
  }
  return j * g.d_len;
}

// Which kernel the prims of a node need (ks_classify), and how a cloud is laid into a ray. Part of dust-volume-march.wgsl.
// What the prims of a node ask of the kernel on this part of a ray: clouds, and shells and planetary nebulae too small to show a shape, are screens, which
// ks_denseN lays in; anything else is ks_prim's.
const KS_ASKS_NOTHING: u32 = 0u;
const KS_ASKS_SCREENS: u32 = 1u;
const KS_ASKS_PRIM: u32 = 2u;
// Exact conservative ray-vs-prim test for classification (zero false negatives).
// Checks exact ellipsoid qq <= 30 for clouds/clusters.
// begin: where the ray starts. A cloud passed before that stands there, as cloud_screen_meet has it.
fn ks_node_asks(node_idx: u32, ol: vec3f, dl: vec3f, begin: f32, t0: f32, t1: f32, fp0: f32, fp_rate: f32, lw: f32) -> u32 {
  // #part node_asks
  var asks = KS_ASKS_NOTHING;
  let pr = vt_prim_range(node_idx);
  if (pr.y == 0u) { return asks; }
  for (var i = 0u; i < pr.y; i++) {
    let q = vt_prims_buf[pr.x + i];
    let kind = q.kind_flags & 0xFFu;
    if (kind == VT_PRIM_GROUP) { i += vt_group_miss(q, ol, dl, begin, t0, t1, fp0, fp_rate, lw, 0xFFFFFFFFu); continue; }
    // #flow if (kind == VT_PRIM_FLOW) { if (fl_crosses(u32(q.params.x), t0, t1)) { return KS_ASKS_PRIM; } continue; }
    // Every kernel reads a cavity (vt_cavity): it has no light and no dust that the disc's own sample does not carry.
    if (kind == VT_PRIM_CAVITY) { continue; }
    if (kind == VT_PRIM_SUM) {
      let oc = ol - q.centre;
      let ts = clamp(-dot(oc, dl) / max(dot(dl, dl), 1e-30), t0, t1);
      let near = oc + ts * dl;
      let fp = (fp0 + fp_rate * max(ts, 0.0)) * lw;
      if (dot(near, near) <= 30.0 * (max(q.params.x, q.params.y) + 0.25 * fp * fp)) { return KS_ASKS_PRIM; }
      continue;
    }
    if (kind == VT_PRIM_HII) {
      let row = vt_hii_seat(q).row;
      if (row == 0u) {
        let away = ol - q.centre + clamp(-dot(ol - q.centre, dl) / max(dot(dl, dl), 1e-30), t0, t1) * dl;
        let wide = (fp0 + fp_rate * max(t1, 0.0)) * lw;
        if (dot(away, away) <= 30.0 * (max(q.params2.x, q.params2.y) + 0.25 * wide * wide)) { return KS_ASKS_PRIM; }
        continue;
      }
      let g = vt_tables[row];
      let oc = ol - q.centre;
      let ts = clamp(-dot(oc, dl) / max(dot(dl, dl), 1e-30), t0, t1);
      let near = oc + ts * dl;
      let fp = (fp0 + fp_rate * max(ts, 0.0)) * lw;
      let rl = g.x / q.params.y;
      let core = VT_YOUNG_PC / q.params.y;
      let mapped = vt_tables[row + HII_MAP].z > 0.0 && rl > 3.0 * fp;
      let reach = select(5.5 * sqrt(max(0.2 * rl * rl, core * core) + 0.25 * fp * fp), 5.5 * 0.45 * rl, mapped);
      let lim = min(reach, q.params.z);
      if (dot(near, near) <= lim * lim) { return KS_ASKS_PRIM; }
      if (mapped) {
        let chord = hii_chord_of(row, oc * q.params.y, dl * q.params.y);
        if (max(chord.x, t0) < min(chord.y, t1)) { return KS_ASKS_PRIM; }
      }
      // Gas drawn into a cloud is read by the walk that knows the clouds, by the rule of gk_begin.
      let more = vt_tables[row + HII_GIANT_GAS];
      if (more.x <= 0.0 && more.y > 0.0) {
        let cloud = vt_tables[row + HII_GIANT];
        let og = oc - cloud.xyz / q.params.y;
        let by = length(og + clamp(-dot(og, dl) / max(dot(dl, dl), 1e-30), t0, t1) * dl) * q.params.y;
        if (by < more.y + more.z && gk_shows(cloud.w, more.y, max(by - more.z, 0.02 * more.y))) { return KS_ASKS_PRIM; }
      }
      continue;
    }
    // #place prim_near
    if (kind == VT_PRIM_SHELL || kind == VT_PRIM_PN) {
      let oc = ol - q.centre;
      let ts = clamp(-dot(oc, dl) / max(dot(dl, dl), 1e-30), t0, t1);
      let near = oc + ts * dl;
      let fp = (fp0 + fp_rate * max(ts, 0.0)) * lw;
      var lim2 = q.params.z * q.params.z + 7.5 * fp * fp;
      if (kind == VT_PRIM_SHELL) { lim2 = rm_reach2(q, fp); }
      if (dot(near, near) > lim2) { continue; }
      var small = false;
      if (kind == VT_PRIM_SHELL) { small = rm_is_small(q, fp); } else { small = pn_is_small(q, fp); }
      if (!small) { return KS_ASKS_PRIM; }
      asks = KS_ASKS_SCREENS;
      continue;
    }
    if (kind != VT_PRIM_CLOUD && kind != VT_PRIM_CLUSTER) { continue; }
    let m = q.rows;
    let oc = ol - q.centre;
    let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
    let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
    let vv = max(dot(v, v), 1e-30);
    let ts = -dot(u0, v) / vv;
    let wq = u0 + ts * v;
    // A cloud is a screen at closest approach; a cluster shines along its chord.
    let qq = dot(wq, wq) * select(1.0, vt_glow_soft(m, (fp0 + fp_rate * max(ts, 0.0)) * lw), kind == VT_PRIM_CLUSTER);
    if (qq > 30.0) { continue; }
    // vt_prims_march gives a cloud of less depth no place either.
    if (kind == VT_PRIM_CLOUD && q.params.x * length(dl) * exp(-0.5 * qq) / sqrt(vv) < VT_CLOUD_LEAST) { continue; }
    let reach = select(0.0, sqrt(30.0 - qq) / sqrt(vv), kind == VT_PRIM_CLUSTER);
    if (kind == VT_PRIM_CLOUD) {
      if (ts < t1 && (ts >= t0 || ts < begin)) { asks = KS_ASKS_SCREENS; }
      continue;
    }
    if (ts + reach >= t0 && ts - reach < t1) { return KS_ASKS_PRIM; }
  }
  return asks;
  // #end node_asks
}
fn ks_screen(tile_wg: u32, li: u32, screen: VtMarchHit, dust_on: f32, stars_on: bool) {
  ks_interval(tile_wg, li, screen.t, screen.t, screen.val * dust_on, dv_hit_light(screen, stars_on));
}

// How far the noise can be seen (ks_tail). Part of dust-volume-march.wgsl.
// Noise fade depths of a tile (ks_fade), from the centre ray of KS_TAIL_ROWS
// tiles stacked into one block of 16 x 8 pixels. Uses the smooth dust column only, so they move smoothly with the camera.
// At transmittance T to depth t the noise is gone when both
//   T (1 - exp(-k S)) <= eps      (S: dust column beyond t)
//   T D <= eps E                  (D: dust light from beyond t, E: the ray's light)
// Each system gets an equal share of eps.
const KS_TAIL_SUB: u32 = 4u;
const KS_TAIL_ROWS: u32 = 4u;
fn ks_tail_node(sys: u32, at: ptr<function, u32>, ol: vec3f, dl: vec3f, g: KsGeom, t: f32, t_out: f32, reach: f32) -> f32 {
  let tq = t + vt_nudge(t, reach);
  let lev = i32(floor(vt_level((g.fp0 + g.fp_rate * tq) * vt_local_per_world(sys), sys)));
  let next = vt_enter(sys, *at, ol, dl, tq, lev);
  let n = next.node;
  *at = n;
  if (n == VT_NONE) { return max(min(t_out, tq + vt_edge(vt_systems[sys].root_lo.w) / max(length(dl), 1e-30)), tq); }
  return max(min(next.t_exit, t_out), tq);
}
@compute @workgroup_size(8, 4, 1)
fn ks_tail(@builtin(global_invocation_id) id: vec3<u32>) {
  let gx = (band.w + 15u) / 16u;
  let gy = (band.y + 1u) / 2u;
  // Units next to each other need not lie next to each other in the picture.
  let stacked = select(KS_TAIL_ROWS, 1u, u_acc.part.w != 0.0);
  let row = id.y * stacked;
  if (id.x >= gx || row >= gy) { return; }
  let rows = min(stacked, gy - row);
  var dense = false;
  for (var i = 0u; i < rows; i++) { dense = dense || ks.data[(row + i) * gx + id.x] >= 2u; }
  if (!dense) { return; }
  var middle = vec2<u32>(min(id.x * 16u + 8u, band.w - 1u), band.x + min(2u * row + rows, band.y - 1u));
  if (u_acc.part.w != 0.0) { middle = min(ks_gid(row * gx + id.x, vec2<u32>(8u, 1u)), textureDimensions(out_t) - 1u); }
  let g = ks_ray_geom(middle);
  let ns = vt_frame.epoch.z;
  var sw = array<f32, 5>(g.near, g.near, g.near, g.near, g.near);
  // Column views and scenes with more systems than the sums below hold keep all noise.
  // So do views that draw the gas itself: its light follows the noise and is not counted here.
  if (obs.counts_pad.z == 2u || ns > 4u || vt_tables[VT_FRAME_STEPS].x > 0.0) { sw = array<f32, 5>(1e30, 1e30, 1e30, 1e30, 1e30); }
  let eps = KS_FAR_EPS / f32(max(ns, 1u));
  let dust = max(obs.flux_cfg.w, 0.0) * g.d_len;
  var light = l_zero();
  var sum_s = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
  var sum_d = array<Light, 4>(l_zero(), l_zero(), l_zero(), l_zero());
  for (var pass_i = 0u; pass_i < 2u; pass_i++) {
    for (var s = 0u; s < min(ns, 4u); s++) {
      let tt = vt_slab(s, g.eye, g.dir);
      let t_in = max(tt.x, g.near);
      let t_out = tt.y;
      if (t_out <= t_in) { continue; }
      m_enter(s);
      let k_ext = l_ext();
      let ol = vt_to_local(s, g.eye);
      let dl = vt_dir_to_local(s, g.dir);
      let reach = length(ol) / max(length(dl), 1e-30);
      var node = VT_NONE;
      var t = t_in;
      var tau = 0.0;
      var rem_s = sum_s[s];
      var rem_d = sum_d[s];
      // Error against the limit at the last segment boundary, per level.
      var prev = vec4f(1e30);
      var end = vec4f(g.near);
      for (var it = 0; it < 256; it++) {
        if (t >= t_out) { break; }
        let t1 = ks_tail_node(s, &node, ol, dl, g, t, t_out, reach);
        let ta = t;
        t = t1;
        if (node == VT_NONE) { continue; }
        let nd = vt_nodes[node];
        if (pass_i == 1u) {
          let pr = vt_prim_range(node);
          for (var k = 0u; k < pr.y; k++) {
            let q = vt_prims_buf[pr.x + k];
            let kind = q.kind_flags & 0xFFu;
            var seat = HiiSeat(0u, 0.0);
            if (kind == VT_PRIM_HII) { seat = vt_hii_seat(q); }
            if (seat.share > 0.0 && vt_tables[seat.row + HII_MAP].z > 0.0) {
              // A mapped region keeps the noise that shaped it.
              let oc3 = ol - q.centre;
              let a3 = max(dot(dl, dl), 1e-30);
              let b3 = dot(oc3, dl);
              let disc3 = b3 * b3 - a3 * (dot(oc3, oc3) - q.params.z * q.params.z);
              if (disc3 > 0.0 && b3 < 0.0) {
                let fp3 = (g.fp0 - g.fp_rate * b3 / a3) * vt_local_per_world(s);
                if (vt_tables[seat.row].x > 3.0 * fp3 * q.params.y) {
                  let ex3 = (sqrt(disc3) - b3) / a3;
                  for (var j = 0u; j < KS_FADE; j++) { sw[j] = max(sw[j], ex3); }
                }
              }
              continue;
            }
            if (kind != VT_PRIM_CAVITY) { continue; }
            // The local cavity's own dust layer and walls belong to ks_prim.
            let r = 1.02 * (2.0 * q.params.x + max(q.params.w, 0.0));
            let oc = ol.xy - q.centre.xy;
            let a = max(dot(dl.xy, dl.xy), 1e-30);
            let b = dot(oc, dl.xy);
            let disc = b * b - a * (dot(oc, oc) - r * r);
            if (disc > 0.0) {
              let ex = (sqrt(disc) - b) / a;
              for (var j = 0u; j < KS_FADE; j++) { sw[j] = max(sw[j], ex); }
            }
          }
        }
        if ((nd.dust & VT_EMPTY) != 0u) { continue; }
        let dt = (t1 - ta) / f32(KS_TAIL_SUB);
        for (var k = 0u; k < KS_TAIL_SUB; k++) {
          let a = ta + dt * f32(k);
          let col = vt_sheet_column_dense1(s, node, g.eye, g.dir, g.fp0, g.fp_rate, a, a + dt, 0.5) * dust;
          let trans = l_attn(k_ext, tau + 0.5 * col, 30.0);
          let j_dust = dv_dust_light(a + 0.5 * dt) * (col / max(obs.flux_cfg.w, 1e-6));
          if (pass_i == 0u) {
            sum_s[s] += col;
            sum_d[s] += l_mul(trans, j_dust);
            var e = j_dust;
            if (g.stars_on) {
              e += star_emis(g.eye + g.dir * (a + 0.5 * dt), max(g.fp0 + g.fp_rate * a, 0.0)) * (dt * g.d_len);
            }
            light += l_mul(trans, e);
          } else {
            rem_s = max(rem_s - col, 0.0);
            rem_d = l_floor0(rem_d - l_mul(trans, j_dust));
            // rem_d relative to the light passing the segment's end.
            let glow = l_share(rem_d, l_mul(l_attn(k_ext, tau + col, 30.0), light));
            let worst = max(1.0 - exp(-l_hi(k_ext) * rem_s), l_hi(glow));
            let err = exp(-KS_FAR_W * vec4f(0.0, 1.0, 2.0, 3.0)) * worst / eps;
            let cross = a + dt * clamp((prev - 1.0) / max(prev - err, vec4f(1e-6)), vec4f(0.0), vec4f(1.0));
            end = select(select(end, cross, prev > vec4f(1.0)), vec4f(a + dt), err > vec4f(1.0));
            prev = err;
          }
          tau += col;
        }
      }
      if (pass_i == 1u) { for (var j = 0u; j < 4u; j++) { sw[j] = max(sw[j], end[j]); } }
    }
  }
  for (var i = 0u; i < rows; i++) {
    let slot = 773u * band.z + ((row + i) * gx + id.x) * KS_FADE;
    for (var j = 0u; j < KS_FADE; j++) { ks.data[slot + j] = bitcast<u32>(sw[j]); }
  }
}

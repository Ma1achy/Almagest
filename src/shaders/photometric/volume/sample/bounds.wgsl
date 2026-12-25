// Upper bounds of a span, and the column of a block. Part of vt-sample.wgsl.
// ------------------------------------------------------------ span-outside bounds & block integrator
// (1 - exp(-x)) / x for x >= 0 without cancellation near 0.
fn vt_phi1(x: f32) -> f32 {
  if (x < 1e-3) { return 1.0 - x * (0.5 - x * (0.16666667 - 0.04166667 * x)); }
  return (1.0 - exp(-x)) / x;
}

// Footprint-banded conservative upper bound on GAMER multiplier Phi over a span
// whose minimum local footprint is fpl_min. Reads vt_tables[VT_FRAME_GAMER] ([all4, 1, 2, 3] bands).
fn vt_phi_max(sys: u32, fpl_min: f32) -> f32 {
  let r = vt_systems[sys].tables.x;
  if (vt_tables[r + VT_SYS_FIELD_SHAPE].x == 0.0) { return 1.0; }
  let scale = vt_tables[r];
  let hi = vt_tables[VT_FRAME_GAMER];
  if (scale.y < 1.04) { return hi.x; }
  let base = (max(fpl_min, 0.0) / scale.x) * max(1.0, scale.w);
  if (base >= 0.5) { return 1.0; }
  var f0 = 1.0;
  for (var k = 0u; k < 4u; k++) { f0 *= scale.y * GAMER_LAC[k]; }
  if (base * f0 >= 0.5) { return hi.y; }
  for (var k = 4u; k < 8u; k++) { f0 *= scale.y * GAMER_LAC[k]; }
  if (base * f0 >= 0.5) { return hi.z; }
  for (var k = 8u; k < 12u; k++) { f0 *= scale.y * GAMER_LAC[k]; }
  if (base * f0 >= 0.5) { return hi.w; }
  return hi.x;
}

// Exact average of vt_halo_profile(sys, z) = exp(-|z - halo.y| / halo.z) over [za, zb].
fn vt_halo_mean_exp(sys: u32, za_loc: f32, zb_loc: f32) -> f32 {
  let halo = vt_tables[vt_systems[sys].tables.x + VT_SYS_HALO];
  if (halo.z <= 0.0) { return 1.0; }
  let h = max(halo.z, 1e-6);
  let a = (za_loc - halo.y) / h;
  let b = (zb_loc - halo.y) / h;
  let dz = abs(b - a);
  if (dz < 1e-5) { return exp(-0.5 * abs(a + b)); }
  if (a * b < 0.0) {
    let aa = abs(a);
    let bb = abs(b);
    return (aa * vt_phi1(aa) + bb * vt_phi1(bb)) / dz;
  }
  return exp(-min(abs(a), abs(b))) * vt_phi1(dz);
}

// Prim-free homogeneous block column integrator for a certified sub-span [ta, tb].
// Returns tau_V (its light: vt_col). Uses r16float halo-only C1 directly
// without u_dust_field or vt_cavity.
fn vt_block_column_dense(s: VtSpan, ray: VtRay, ta: f32, tb: f32, pure_halo: bool) -> f32 {
  vt_col_begin();
  for (var k = 0u; k < s.n; k++) {
    let sys = s.sys[k];
    vt_sys_row = vt_systems[sys].tables.x;
    let lw = vt_local_per_world(sys);
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    let dl_len = length(dl);
    let len = (tb - ta) * dl_len;
    let fpl = max(ray.fp0 + ray.fp_rate * 0.5 * (ta + tb), vt_frame.pix.y) * lw;
    let n = s.node[k];
    let nd = vt_nodes[n];
    let hc = vt_halo_chord(sys, ol, dl);
    let ha = max(ta, hc.x);
    let hb = min(tb, hc.y);
    if (hb > ha) {
      let za = (ol + dl * ha).z;
      let zb = (ol + dl * hb).z;
      let th = mix(ha, hb, vt_halo_at(sys, za, zb, ray.jitter));
      let ph = ol + dl * th;
      let fph = max(ray.fp0 + ray.fp_rate * (0.5 * (ha + hb)), vt_frame.pix.y) * lw;
      let levh = vt_level(fph, sys);
      let lvh = i32(floor(levh));
      let direct = nd.child == 0u && vt_node_level(nd) < lvh;
      var c1x = 0.0;
      if (direct) {
        c1x = vt_read_page(nd, ph);
      } else {
        let nu = vt_locate(sys, n, ph, lvh);
        if (nu != VT_NONE) {
          c1x = vt_fetch_dust(nu, ph);
          let nund = vt_nodes[nu];
          let up = vt_node_parent(nund);
          if (vt_node_level(nund) == lvh && up != VT_NO_PARENT && levh < f32(vt_max_level(sys))) {
            let w = 1.0 - (levh - f32(lvh));
            if (w > 0.0) {
              c1x = mix(c1x, vt_fetch_dust(up, ph), w);
            }
          }
        }
      }
      vt_col_halo(th, c1x * vt_halo_mean_exp(sys, za, zb) * vt_halo_fade(sys, dl, hc, ha, hb) * (hb - ha) * dl_len);
    }
    if (pure_halo) { continue; }
    let dc = vt_disc_column(sys, ol + dl * ta, ol + dl * tb, len, fpl, ray.jitter);
    vt_col_disc(mix(ta, tb, dc.s), dc.tau.x + dc.tau.y + dc.tau.z + dc.tau.w);
  }
  return vt_col.disc + vt_col.halo;
}

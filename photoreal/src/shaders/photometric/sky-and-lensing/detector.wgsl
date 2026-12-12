// #import ./hash.wgsl

// Screen-space detector artefacts (satellite trail, pupil ghost, cosmic rays).
// Future O stage: split by origin (O4): trail -> scene, ghost -> optics, cosmic rays -> detector.

fn eval_detector_artefacts(p_px: vec2<f32>, screen_wh: vec2<f32>, seed: u32, mode_id: u32) -> vec3<f32> {
  if (mode_id == 0u) {
    return vec3<f32>(0.0);
  }
  let h0 = pcg3d_sky(seed + 401u, 19u, 73u);
  if (mode_id == 1u) {
    let ang = 0.42 + 0.75 * u32_to_u01(h0.x);
    let n_perp = vec2<f32>(-sin(ang), cos(ang));
    let t_dir = vec2<f32>(cos(ang), sin(ang));
    let anchor = screen_wh * vec2<f32>(0.5 + 0.22 * (u32_to_u01(h0.y) - 0.5), 0.5 + 0.22 * (u32_to_u01(h0.z) - 0.5));
    let d_perp = dot(p_px - anchor, n_perp);
    if (abs(d_perp) > 7.0) {
      return vec3<f32>(0.0);
    }
    let s_along = dot(p_px - anchor, t_dir);
    let glint = 0.65 + 0.55 * pow(0.5 + 0.5 * sin(s_along * 0.032 + u32_to_u01(h0.z) * 6.28), 3.0);
    let prof = exp(-d_perp * d_perp * 0.72) + 0.14 * exp(-d_perp * d_perp * 0.09);
    return vec3<f32>(0.96, 0.98, 1.05) * (prof * glint * 1.45);
  }
  if (mode_id == 2u) {
    let r_ghost = min(screen_wh.x, screen_wh.y) * (0.14 + 0.06 * u32_to_u01(h0.x));
    let g_ctr = screen_wh * vec2<f32>(0.34 + 0.32 * u32_to_u01(h0.y), 0.34 + 0.32 * u32_to_u01(h0.z));
    let dg = p_px - g_ctr;
    let rg = length(dg);
    if (rg > r_ghost * 1.25) {
      return vec3<f32>(0.0);
    }
    let outer_edge = smoothstep(r_ghost * 1.04, r_ghost * 0.92, rg);
    let inner_hole = smoothstep(r_ghost * 0.30, r_ghost * 0.40, rg);
    let rim_bright = 1.0 + 1.35 * exp(-pow((rg - r_ghost * 0.94) / max(r_ghost * 0.05, 1.5), 2.0));
    let spider_cut = 1.0 - 0.55 * max(
      exp(-pow((dg.x + dg.y) * 0.35, 2.0)),
      exp(-pow((dg.x - dg.y) * 0.35, 2.0)),
    );
    let pupil = outer_edge * inner_hole * rim_bright * spider_cut;
    return vec3<f32>(0.36, 0.52, 0.78) * (pupil * 0.22);
  }
  var cr_acc = vec3<f32>(0.0);
  for (var k: u32 = 0u; k < 7u; k = k + 1u) {
    let hc = pcg3d_sky(seed + 887u, k * 53u + 7u, k * 131u + 29u);
    let c0 = screen_wh * vec2<f32>(0.12 + 0.76 * u32_to_u01(hc.x), 0.12 + 0.76 * u32_to_u01(hc.y));
    let c_ang = u32_to_u01(hc.z) * 6.2831853;
    let c_len = 8.0 + 34.0 * u32_to_u01(hc.x ^ hc.z);
    let dir_c = vec2<f32>(cos(c_ang), sin(c_ang));
    let rel = p_px - c0;
    let t_seg = clamp(dot(rel, dir_c), 0.0, c_len);
    let dist2 = dot(rel - dir_c * t_seg, rel - dir_c * t_seg);
    if (dist2 < 4.5) {
      let bead = 0.75 + 0.45 * sin(t_seg * 1.9);
      cr_acc = cr_acc + vec3<f32>(0.95, 1.05, 0.88) * (exp(-dist2 * 1.65) * bead * 2.6);
    }
  }
  return cr_acc;
}

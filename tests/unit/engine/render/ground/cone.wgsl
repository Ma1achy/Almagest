// #import ./core.wgsl

@group(0) @binding(7) var<storage, read_write> tile_starts: array<vec2f>;

@compute @workgroup_size(64)
fn ground_cone_start(@builtin(global_invocation_id) gid: vec3u) {
  let width_px = u32(cfg.downM.w + 0.5);
  let height_px = u32(cfg.fwdM.w + 0.5);
  let tiles_x = (width_px + TILE_PX - 1u) / TILE_PX;
  let tiles_y = (height_px + TILE_PX - 1u) / TILE_PX;
  let idx = gid.x;
  if (idx >= tiles_x * tiles_y) { return; }

  let tx = idx % tiles_x;
  let ty = idx / tiles_x;
  let cx = min(f32(tx * TILE_PX) + 4.0, cfg.downM.w - 0.5);
  let cy = min(f32(ty * TILE_PX) + 4.0, cfg.fwdM.w - 0.5);
  let eye_m = cfg.eyeM.xyz;
  let ray_d = ray_for_pixel(cx, cy);
  if (is_sphere() && world_altitude(eye_m) > 0.05 * cfg.eyeM.w) {
    tile_starts[idx] = vec2f(0.0, 0.0);
    return;
  }
  let tan_cone = 5.2 / max(cfg.rightM.w, 1.0);
  var span = ray_bounds_span(eye_m, ray_d);
  if (!is_sphere()) {
    let margin = max(cfg.rockJoints.w, 1.0) + max(cfg.stoneParams.y * 4.0, 0.5) + abs(cfg.sandColor.w) + abs(cfg.lavaParams.w);
    let hi_m = cfg.heightBounds.y + margin;
    let lo_m = cfg.heightBounds.x - margin;
    let root_span = select(0.0, page_heads[0].origin.z, cfg.atlasInfo.x > 0u);
    let max_dist = max(max(cfg.domainMin.z, root_span) * 1.4, max(24000.0, max(eye_m.z - lo_m, 0.0) * 8.0));
    let dz_min = max(ray_d.z - tan_cone * 1.45, -0.9999);
    let dz_max = min(ray_d.z + tan_cone * 1.45, 0.9999);
    var t0_c = cfg.originM.w;
    var t1_c = max_dist;
    if (eye_m.z > hi_m) {
      if (dz_min >= -1e-5) {
        tile_starts[idx] = vec2f(0.0, 0.0);
        return;
      }
      t0_c = max(t0_c, (hi_m - eye_m.z) / dz_min);
    }
    if (dz_max < -1e-5) {
      t1_c = min(t1_c, (lo_m - eye_m.z) / dz_max);
    } else if (dz_min > 1e-5 && eye_m.z < hi_m) {
      t1_c = min(t1_c, (hi_m - eye_m.z) / dz_min);
    }
    if (cfg.atlasInfo.x > 0u && sd_wall_count() == 0u) {
      let root = page_heads[0];
      let kind = (root.tag.w >> 8u) & 255u;
      if (kind == 2u && root.origin.z > 0.0) {
        let pad = root.origin.z * 0.02 + 20.0;
        let bmin = root.origin.xy - vec2f(pad);
        let bmax = root.origin.xy + vec2f(root.origin.z + pad);
        if (abs(ray_d.x) > 1e-6) {
          let tx0 = (bmin.x - eye_m.x) / ray_d.x;
          let tx1 = (bmax.x - eye_m.x) / ray_d.x;
          t0_c = max(t0_c, min(tx0, tx1));
          t1_c = min(t1_c, max(tx0, tx1));
        }
        if (abs(ray_d.y) > 1e-6) {
          let ty0 = (bmin.y - eye_m.y) / ray_d.y;
          let ty1 = (bmax.y - eye_m.y) / ray_d.y;
          t0_c = max(t0_c, min(ty0, ty1));
          t1_c = min(t1_c, max(ty0, ty1));
        }
      }
    }
    span = vec2f(t0_c, t1_c);
  }
  if (span.y <= span.x) {
    tile_starts[idx] = vec2f(0.0, 0.0);
    return;
  }

  let has_walls = sd_wall_count() > 0u && !is_sphere();
  var t = span.x;
  var steps = 0.0;

  for (var i = 0u; i < CONE_STEPS; i++) {
    if (t >= span.y) { break; }
    steps += 1.0;
    let q = eye_m + ray_d * t;
    let r_cone = t * tan_cone;
    var wall_cap = 1e30;
    if (has_walls) {
      let w_pad = r_cone * 1.85 + 8.0;
      let w_ray = eval_walls_ray(q, ray_d, max(r_cone, 0.25), r_cone * 1.5 + 10.0);
      if (w_ray.x <= w_pad) {
        let back_w = max(r_cone * 1.80 + 6.0, 2.0);
        t = max(span.x, t - back_w);
        break;
      }
      if (w_ray.x < 1e8) {
        wall_cap = min(wall_cap, (w_ray.x - w_pad) * 0.62);
      }
      if (w_ray.y < 1e8) {
        wall_cap = min(wall_cap, max(w_ray.y + 4.0, r_cone * 0.5));
      }
    }

    let loc = locate_page(q, max(r_cone * 3.0, 0.10));
    let alt_q = world_altitude(q);
    let up = world_up(q);
    let dz = dot(ray_d, up);
    let falls = max(-dz, 0.0);
    let max_drop = max(-dz + tan_cone * 1.4, 0.0);

    if (!is_sphere() && loc.found) {
      let root = page_heads[0];
      let m_root = block_margin(vec4f(root.bounds.y, root.bounds.z, root.bounds.w, 1.0));
      let ceil_m = max(root.bounds.z, cfg.heightBounds.y) + m_root;
      let root_gap = alt_q - (ceil_m + r_cone * 2.5 + 1.0);
      if (root_gap > 0.0 && max_drop <= 1e-4) {
        let skip_sky = min(span.y - t + 1.0, wall_cap);
        t += max(skip_sky, max(r_cone * 0.4, 0.5));
        continue;
      }
      var best_skip = 0.0;
      var cur_slot = loc.slot;
      for (var up_i = 0u; up_i < 6u; up_i++) {
        let ph = page_heads[cur_slot];
        let m_p = block_margin(vec4f(ph.bounds.y, ph.bounds.z, ph.bounds.w, 1.0));
        let p_gap = alt_q - (ph.bounds.z + m_p + r_cone * sqrt(1.0 + min(ph.bounds.w * ph.bounds.w, 16.0)) + 0.35);
        if (p_gap <= 0.0) { break; }
        let p_span = max(ph.origin.z, 1e-4);
        let px0 = ph.origin.x;
        let py0 = ph.origin.y;
        let tx = select(select(1e30, (px0 - q.x) / ray_d.x, ray_d.x < -1e-6), (px0 + p_span - q.x) / ray_d.x, ray_d.x > 1e-6);
        let ty = select(select(1e30, (py0 - q.y) / ray_d.y, ray_d.y < -1e-6), (py0 + p_span - q.y) / ray_d.y, ray_d.y > 1e-6);
        let exit_p = max(min(tx, ty) - r_cone * 1.35, 0.0);
        let t_drop_p = select(1e30, p_gap / max(max_drop, 1e-4), max_drop > 1e-4);
        best_skip = max(best_skip, min(exit_p, t_drop_p * 0.78));
        if (ph.offsets.w == 0xffffffffu) { break; }
        cur_slot = ph.offsets.w;
      }
      let skip_p = min(best_skip, wall_cap);
      if (skip_p > max(r_cone * 0.35, 0.25)) {
        t += skip_p;
        continue;
      }
    }

    let blk = block_bound_cone_r(loc, r_cone);
    let m_blk = block_margin(blk);
    let steep = max(blk.z, 0.14);
    let cone_pad = r_cone * sqrt(1.0 + min(steep * steep, 16.0)) + 0.28;
    let gap_blk = alt_q - (blk.y + m_blk + cone_pad);

    if (gap_blk > 0.0) {
      let safe_lip = gap_blk / max(min(cfg.heightBounds.z, 6.0) + max_drop + tan_cone * (1.0 + steep) + 0.30, 0.55);
      var adv = safe_lip * 0.80;
      if (!is_sphere() && use_sub_blocks()) {
        let exit_b = max(block_exit_local(loc, q, ray_d) - r_cone * 1.20, 0.0);
        let t_drop = select(1e30, gap_blk / max(max_drop, 1e-4), max_drop > 1e-4);
        let inside_b = min(exit_b, t_drop * 0.78);
        adv = max(adv, inside_b);
      }
      t += max(min(adv, wall_cap), max(r_cone * 0.25, 0.18));
      continue;
    }

    let pg = sample_page(q, max(r_cone, 0.05));
    let raw_steep = length(pg.grad_xy);
    let loc_steep = max(raw_steep, 0.12) + select(0.06, 0.55, pg.rock > 0.05);
    let loc_slope_k = sqrt(1.0 + min(loc_steep * loc_steep, 20.0));
    let is_rock_loc = !has_walls && (pg.rock > 0.05 || raw_steep > cfg.rockSlope.x);
    let loc_m = select(0.0, cfg.rockJoints.w * loc_slope_k + 1.2, is_rock_loc) + select(0.0, min(cfg.stoneParams.y * 0.75, 0.16), cfg.stoneParams.x > 0.001) + 0.12;
    let gap_loc = alt_q - (pg.height_m + loc_m + r_cone * sqrt(1.0 + loc_steep * loc_steep));
    if (gap_loc <= 0.08) {
      if (i < 3u && dz > raw_steep - 0.02) {
        t += min(max(0.8, r_cone * 2.0), wall_cap);
        continue;
      }
      let back_m = max(r_cone * (0.95 + 0.65 * falls), 0.30);
      t = max(span.x, t - back_m);
      break;
    }
    let step_loc = gap_loc / max(loc_steep + max_drop + tan_cone * (1.0 + loc_steep) + 0.20, 0.52);
    t += max(min(step_loc * 0.80, wall_cap), max(r_cone * 0.22, 0.10));
  }

  tile_starts[idx] = vec2f(t, steps);
}

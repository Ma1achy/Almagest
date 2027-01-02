// #import ./core.wgsl

@group(0) @binding(7) var<storage, read> tile_starts: array<vec2f>;
@group(0) @binding(8) var<storage, read_write> pixels: array<vec2u>;

// source: planet-land-2/planet-surfaces/draw.ts (ACES filmic tone curve)
fn aces_film(x: vec3f) -> vec3f {
  let lo = min(min(x.r, x.g), x.b);
  var c = x;
  if (lo < 0.0) {
    let y = max(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, 0.0);
    let k = y / max(y - lo, 1e-9);
    c = vec3f(y) + (c - vec3f(y)) * k;
  }
  let v = max(c * 0.72, vec3f(0.0));
  return clamp((v * (2.51 * v + vec3f(0.03))) / (v * (2.43 * v + vec3f(0.59)) + vec3f(0.14)), vec3f(0.0), vec3f(1.0));
}

fn tone_map_pixel(rad: vec3f) -> vec3f {
  if (!is_sphere() && sd_has_air()) {
    let wb_t = scene_data[7].rgb;
    let wb_w = scene_data[6].w;
    let gain = scene_data[7].w;
    let balanced = max(rad * gain, vec3f(0.0)) / max(vec3f(1.0) + wb_w * (wb_t - vec3f(1.0)), vec3f(0.1));
    if (sd_film_aces()) {
      return linear_to_srgb(aces_film(balanced));
    }
    return linear_to_srgb(pr_develop(balanced));
  }
  let exp_rad = max(rad * cfg.sunFlux.w, vec3f(0.0));
  if (sd_film_aces()) {
    return linear_to_srgb(aces_film(exp_rad));
  }
  return linear_to_srgb(pr_develop(exp_rad));
}

@compute @workgroup_size(64)
fn ground_trace(@builtin(global_invocation_id) gid: vec3u) {
  let width_px = u32(cfg.downM.w + 0.5);
  let height_px = u32(cfg.fwdM.w + 0.5);
  let idx = gid.x;
  if (idx >= width_px * height_px) { return; }

  let px = idx % width_px;
  let py = idx / width_px;
  let eye_m = cfg.eyeM.xyz;
  let ray_d = ray_for_pixel(f32(px) + 0.5, f32(py) + 0.5);
  let up_eye = world_up(eye_m);

  let tiles_x = (width_px + TILE_PX - 1u) / TILE_PX;
  let tile_idx = (py / TILE_PX) * tiles_x + (px / TILE_PX);
  let cone_info = tile_starts[tile_idx];
  let cone_steps_u = min(u32(cone_info.y + 0.5), 255u);

  let span = ray_bounds_span(eye_m, ray_d);
  var t = span.x;
  let allow_cone = use_cone_start() && !(is_sphere() && world_altitude(eye_m) > 0.05 * cfg.eyeM.w);
  if (allow_cone && cone_info.x > t) {
    let safe_sky_skip = is_sphere() || eye_m.z <= cfg.heightBounds.y + 4.0 || ray_d.z >= -0.05;
    if (cone_info.x < span.y || safe_sky_skip) {
      t = cone_info.x;
    }
  }

  let has_walls = sd_wall_count() > 0u && !is_sphere();
  var prev_t = t;
  var prev_gap = 1e6;
  var hit_found = false;
  var hit_t = t;
  var trace_steps = 0u;

  if (span.y > span.x && t <= span.y) {
    if (t > span.x) {
      var start_check = eval_surface_gap(eye_m + ray_d * t, pixel_footprint_m(t), true);
      if (start_check.gap_m <= 0.0) {
        var back = max(t * 0.06, 8.0);
        for (var bk = 0u; bk < 5u; bk++) {
          t = max(span.x, t - back);
          start_check = eval_surface_gap(eye_m + ray_d * t, pixel_footprint_m(t), true);
          if (start_check.gap_m > 0.0 || t <= span.x) { break; }
          back *= 2.5;
        }
        if (start_check.gap_m <= 0.0) { t = span.x; }
        prev_t = t;
      }
    }
    for (var i = 0u; i < TRACE_STEPS; i++) {
      if (t > span.y) { break; }
      trace_steps = i + 1u;
      let q = eye_m + ray_d * t;
      let fp_m = pixel_footprint_m(t);
      let alt_q = world_altitude(q);
      var w_ray = vec2f(1e9, 1e9);
      if (has_walls) {
        w_ray = eval_walls_ray(q, ray_d, fp_m, 4.0);
      }
      let near_w = has_walls && w_ray.x < 18.0;
      let loc = locate_page(q, fp_m);
      let blk = block_bound_for(loc);
      let m_blk = block_margin(blk);

      if (use_sub_blocks() && !near_w && alt_q > blk.y + m_blk) {
        let up_q = world_up(q);
        let dz = dot(ray_d, up_q);
        let gap_b = alt_q - (blk.y + m_blk);
        prev_t = t;
        prev_gap = gap_b;
        let loc_max_steep = select(min(cfg.heightBounds.z, 6.0), min(page_heads[loc.slot].bounds.w, 6.0), loc.found);
        var adv = gap_b / max(loc_max_steep + max(-dz, 0.0) + 0.18, 0.45);
        if (!is_sphere()) {
          let exit_b = block_exit_local(loc, q, ray_d);
          let t_drop = select(1e30, gap_b / max(-dz, 1e-5), dz < 0.0);
          var skip_m = min(exit_b, t_drop);
          let root = page_heads[0];
          let m_root = block_margin(vec4f(root.bounds.y, root.bounds.z, root.bounds.w, 1.0));
          if (alt_q > max(root.bounds.z, cfg.heightBounds.y) + m_root && dz >= 0.0) {
            skip_m = span.y - t + 1.0;
          } else if (loc.found) {
            var cur_slot = loc.slot;
            for (var up_i = 0u; up_i < 6u; up_i++) {
              let ph = page_heads[cur_slot];
              let m_p = block_margin(vec4f(ph.bounds.y, ph.bounds.z, ph.bounds.w, 1.0));
              let gap_p = alt_q - (ph.bounds.z + m_p);
              if (gap_p <= 0.0) { break; }
              let p_span = max(ph.origin.z, 1e-4);
              let px0 = ph.origin.x;
              let py0 = ph.origin.y;
              let tx = select(select(1e30, (px0 - q.x) / ray_d.x, ray_d.x < -1e-6), (px0 + p_span - q.x) / ray_d.x, ray_d.x > 1e-6);
              let ty = select(select(1e30, (py0 - q.y) / ray_d.y, ray_d.y < -1e-6), (py0 + p_span - q.y) / ray_d.y, ray_d.y > 1e-6);
              let exit_p = max(min(tx, ty), 0.0) + min(0.002 * p_span, max(fp_m * 0.5, 0.5));
              let t_drop_p = select(1e30, gap_p / max(-dz, 1e-5), dz < 0.0);
              skip_m = max(skip_m, min(exit_p, t_drop_p * 0.96));
              if (ph.offsets.w == 0xffffffffu) { break; }
              cur_slot = ph.offsets.w;
            }
          }
          adv = max(adv, skip_m);
        }
        if (has_walls) {
          if (w_ray.x < 1e8) { adv = min(adv, max(w_ray.x * 0.72, 0.50)); }
          if (w_ray.y < 1e8) { adv = min(adv, max(w_ray.y + 1.0, 1.0)); }
        }
        t += max(adv, max(fp_m * 0.65, 0.04));
        continue;
      }

      let use_det = (alt_q < blk.y + m_blk + 2.0) || near_w;
      let ev = eval_surface_gap(q, fp_m, use_det);
      if (ev.gap_m <= 0.0) {
        hit_found = true;
        var t_lo = prev_t;
        var g_lo = eval_surface_gap(eye_m + ray_d * t_lo, pixel_footprint_m(t_lo), true).gap_m;
        var t_hi = t;
        var g_hi = select(eval_surface_gap(q, fp_m, true).gap_m, ev.gap_m, use_det);
        hit_t = t;
        if (g_lo > 0.0 && g_hi <= 0.0) {
          let max_refine = select(SECANT_STEPS, 12u, (t_hi - t_lo) > 20.0 * fp_m);
          for (var s = 0u; s < max_refine; s++) {
            let frac = select(clamp(g_lo / max(g_lo - g_hi, 1e-8), 0.12, 0.88), 0.5, (s & 1u) == 1u);
            let tm = mix(t_lo, t_hi, frac);
            let gm = eval_surface_gap(eye_m + ray_d * tm, pixel_footprint_m(tm), true).gap_m;
            hit_t = tm;
            if (gm > 0.0) { t_lo = tm; g_lo = gm; } else { t_hi = tm; g_hi = gm; }
            if (abs(gm) < 0.04 * fp_m) { break; }
          }
        }
        break;
      }

      prev_t = t;
      prev_gap = ev.gap_m;
      let up_q = world_up(q);
      let falls = max(-dot(ray_d, up_q), 0.0);
      let grad_len = length(ev.page.grad_xy);
      let rise_along = select(grad_len, max(dot(ray_d.xy, ev.page.grad_xy), 0.0), !is_sphere());
      let blk_lip = select(blk.z * 0.45, blk.z * 0.55, ev.gap_m < 6.0 || alt_q < blk.y + m_blk + 3.0);
      let lip_height = max(rise_along, blk_lip) + falls + 0.15;
      let wall_lip = select(1.85, 1.35, ev.gap_m > 30.0);
      let cliff_lip = select(max(lip_height, 3.6 + 1.5 * cfg.rockBeds.y), wall_lip, ev.hit_wall);
      let lip = mix(lip_height, cliff_lip, ev.rock_w);
      let grow = exp2(f32(max(i, 18u) - 18u) / 8.0);
      let min_lip = select(0.65, 0.38, use_sub_blocks() && !ev.hit_wall && ev.rock_w < 0.05);
      let step_m = max(ev.gap_m / max(lip, min_lip), max(fp_m * 0.50 * grow, 0.015));
      t += step_m;
    }
  }

  let dbg = debug_mode();
  if (dbg == 1u) {
    let col = heat_ramp(f32(trace_steps) / 36.0);
    pixels[idx] = vec2u(pack_rgba8(col), min(trace_steps, 255u) | (cone_steps_u << 16u) | (select(0u, 1u, hit_found) << 24u));
    return;
  }
  if (dbg == 2u) {
    let c_val = clamp(cone_info.x / max(span.y, 1.0), 0.0, 1.0);
    pixels[idx] = vec2u(pack_rgba8(heat_ramp(c_val)), min(trace_steps, 255u) | (cone_steps_u << 16u) | (select(0u, 1u, hit_found) << 24u));
    return;
  }

  if (!hit_found) {
    let sky = sky_radiance(ray_d, up_eye);
    let space_miss = is_sphere() && dot(sky, sky) < 1e-8;
    let alpha_u8 = select(255u, 0u, space_miss);
    pixels[idx] = vec2u(pack_rgba8_alpha(tone_map_pixel(sky), alpha_u8), min(trace_steps, 255u) | (cone_steps_u << 16u));
    return;
  }

  var hit_p = eye_m + ray_d * hit_t;
  let fp_hit = pixel_footprint_m(hit_t);
  let ev_hit = eval_surface_gap(hit_p, fp_hit, true);

  var stone = StoneHit(false, hit_t, hit_p, vec3f(0.0, 0.0, 1.0), vec3f(0.25), 0.75, 1.0, 0u);
  if (!ev_hit.hit_wall) {
    stone = trace_stones_near(eye_m, ray_d, hit_t, hit_p, ev_hit.page, fp_hit);
  }

  var final_t = hit_t;
  var final_p = hit_p;
  var normal = vec3f(0.0, 0.0, 1.0);
  var look: SurfaceLook;

  if (stone.hit) {
    final_t = stone.t_m;
    final_p = stone.pos_m;
    normal = stone.normal;
    let alt_s = world_altitude(final_p);
    var st_wet = 0.0;
    if (cfg.waterLevel.y > 0.001) {
      st_wet = (1.0 - smoothstep(0.0, cfg.waterLevel.y, alt_s - cfg.waterLevel.x)) * 0.94;
    }
    let st_col = wet_film_albedo(stone.color, st_wet);
    let st_rough = mix(stone.rough, 0.14, st_wet);
    look = SurfaceLook(st_col, st_rough, mix(1.50, 1.333, st_wet), vec3f(0.0), st_wet, 0.0, 1.0, stone.ao, st_wet * 0.35);
  } else if (ev_hit.hit_wall) {
    normal = eval_surface_normal(hit_p, ev_hit, fp_hit);
    if (dot(normal, -ray_d) < 0.0) { normal = -normal; }
    let w_shade = shade_wall_hit(ev_hit.wall, fp_hit);
    let w_snow = w_shade.w;
    let w_rough = mix(cfg.rockWeathered.w, cfg.snowParams.z, w_snow);
    look = SurfaceLook(w_shade.rgb, w_rough, mix(1.48, 1.31, w_snow), vec3f(0.0), 0.0, w_snow, 1.0 - w_snow, 1.0, w_snow * 0.45);
  } else {
    normal = eval_surface_normal(hit_p, ev_hit, fp_hit);
    let v_dot = dot(normal, -ray_d);
    if (v_dot < 0.02) {
      let up_h = world_up(hit_p);
      normal = normalize(normal - ray_d * (0.04 - v_dot) + up_h * 0.05);
    }
    look = shade_cover(hit_p, normal, ev_hit.page, ev_hit.relief, ev_hit.cliff, ev_hit.bank, fp_hit);
  }

  let sh = trace_sun_shadow(final_p, normal, ev_hit.page, fp_hit, ev_hit.hit_wall, select(0u, stone.seed, stone.hit));
  let sky_ao = eval_sky_ao(final_p, normal, fp_hit, ev_hit.hit_wall);
  var rad = light_surface(final_p, normal, -ray_d, look, sh.vis, sky_ao.open, sky_ao.bounce, fp_hit);

  let water_lvl = cfg.waterLevel.x;
  let alt_hit = world_altitude(final_p);
  let eye_alt = world_altitude(eye_m);
  if (water_lvl > -1e7 && alt_hit < water_lvl && eye_alt > water_lvl) {
    var t_water = -1.0;
    if (is_sphere()) {
      let sp_w = sphere_shell_span(eye_m, ray_d, cfg.eyeM.w + water_lvl);
      if (sp_w.y > sp_w.x) { t_water = sp_w.x; }
    } else if (ray_d.z < -1e-5) {
      t_water = (water_lvl - eye_m.z) / ray_d.z;
    }
    if (t_water > cfg.originM.w && t_water < final_t) {
      let wp = eye_m + ray_d * t_water;
      let up_w = world_up(wp);
      let depth_m = max(water_lvl - alt_hit, 0.0);
      let absorb = vec3f(0.42, 0.14, 0.10) * min(depth_m, 40.0);
      let under_thru = exp(-absorb);
      let fp_w = pixel_footprint_m(t_water);
      let w_wave = g_shows(0.24, fp_w);
      let flow = cfg.waterLevel.z;
      let t1_w = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(up_w.z) < 0.9), up_w));
      let t2_w = cross(up_w, t1_w);
      let uv_w = vec2f(dot(wp, t1_w), dot(wp, t2_w));
      let wx = g_gn2(uv_w * 2.2 + vec2f(flow * 0.6, 0.0), cfg.atlasInfo.w + 90u) + 0.45 * g_gn2(uv_w * 5.5 + vec2f(flow * 1.1, 2.3), cfg.atlasInfo.w + 92u);
      let wy = g_gn2(uv_w * 2.2 + vec2f(4.3, flow * 0.6), cfg.atlasInfo.w + 91u) + 0.45 * g_gn2(uv_w * 5.5 + vec2f(7.1, flow * 1.1), cfg.atlasInfo.w + 93u);
      let wn = normalize(up_w + (t1_w * wx + t2_w * wy) * (0.045 * w_wave));
      let cos_v = max(dot(wn, -ray_d), 0.02);
      let f_w = fresnel(cos_v, 1.333);
      let refl_d = 2.0 * dot(wn, -ray_d) * wn + ray_d;
      let day_w = select(1.0, smoothstep(-0.14, 0.20, dot(up_w, cfg.sunDir.xyz)), is_sphere());
      let env_col = sky_radiance(refl_d, up_w) * day_w;
      let sun_up_w = max(dot(up_w, cfg.sunDir.xyz), 0.0);
      let spec_w = ggx_specular(wn, cfg.sunDir.xyz, -ray_d, max(cfg.waterColor.w, 0.045), 1.333) * sh.vis;
      let beam_w = select(cfg.sunFlux.rgb, sd_air_beam(water_lvl), !is_sphere() && sd_has_air());
      let deep_scatter = cfg.waterColor.rgb * (beam_w * sun_up_w * 0.34 + cfg.skyZenith.rgb * 0.48 * day_w);
      let refracted = rad * under_thru + deep_scatter * (vec3f(1.0) - under_thru);
      rad = mix(refracted, env_col, clamp(f_w * 0.82, 0.0, 0.92)) + beam_w * spec_w;
      final_t = t_water;
    }
  }

  let aer = aerial_perspective(eye_m, ray_d, final_t, up_eye);
  rad = rad * aer.thru + aer.inscatter;

  var out_srgb = tone_map_pixel(rad);
  if (dbg == 3u) {
    out_srgb = normal * 0.5 + vec3f(0.5);
  } else if (dbg == 4u) {
    out_srgb = vec3f(look.rock, look.snow, look.wet);
  } else if (dbg == 5u) {
    let slope_v = length(ev_hit.page.grad_xy);
    out_srgb = heat_ramp(slope_v / 1.5);
  } else if (dbg == 6u) {
    out_srgb = vec3f(sh.vis, sky_ao.open, look.ao);
  } else if (dbg == 7u) {
    out_srgb = select(vec3f(ev_hit.bank.fine_share, ev_hit.bank.far_cover, 1.0 - ev_hit.bank.contact_ao), vec3f(1.0, 0.65, 0.2), stone.hit);
  }

  let hit_flag = select(1u, 3u, stone.hit);
  let stats_word = min(trace_steps, 255u) | (min(sh.steps, 255u) << 8u) | (cone_steps_u << 16u) | (hit_flag << 24u);
  pixels[idx] = vec2u(pack_rgba8(out_srgb), stats_word);
}

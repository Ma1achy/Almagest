// #import ./cover.wgsl

const TILE_PX = 8u;
const CONE_STEPS = 72u;
const TRACE_STEPS = 224u;
const SECANT_STEPS = 6u;
const SHADOW_STEPS = 56u;

fn ray_for_pixel(px_f: f32, py_f: f32) -> vec3f {
  let dx = (px_f - 0.5 * cfg.downM.w) / max(cfg.rightM.w, 1.0);
  let dy = (py_f - 0.5 * cfg.fwdM.w) / max(cfg.rightM.w, 1.0);
  return normalize(cfg.fwdM.xyz + cfg.rightM.xyz * dx + cfg.downM.xyz * dy);
}

fn pixel_footprint_m(dist_m: f32) -> f32 {
  return max(dist_m / max(cfg.rightM.w, 1.0), 1e-4);
}

fn sphere_shell_span(eye_m: vec3f, ray_d: vec3f, shell_r: f32) -> vec2f {
  if (has_sphere_anchor()) {
    let r_m = cfg.eyeM.w;
    let h = shell_r - r_m;
    let u = cfg.originM.xyz;
    let b = r_m * dot(u, ray_d) + dot(eye_m, ray_d);
    let c = 2.0 * r_m * (dot(u, eye_m) - h) + dot(eye_m, eye_m) - h * h;
    let disc = b * b - c;
    if (disc < 0.0) { return vec2f(1.0, -1.0); }
    let sq = sqrt(disc);
    return vec2f(max(-b - sq, cfg.originM.w), -b + sq);
  }
  let b = dot(eye_m, ray_d);
  let c = dot(eye_m, eye_m) - shell_r * shell_r;
  let disc = b * b - c;
  if (disc < 0.0) { return vec2f(1.0, -1.0); }
  let sq = sqrt(disc);
  return vec2f(max(-b - sq, cfg.originM.w), -b + sq);
}

fn ray_bounds_span(eye_m: vec3f, ray_d: vec3f) -> vec2f {
  let margin = max(cfg.rockJoints.w, 1.0) + max(cfg.stoneParams.y * 4.0, 0.5) + abs(cfg.sandColor.w) + abs(cfg.lavaParams.w);
  let hi_m = cfg.heightBounds.y + margin;
  let lo_m = cfg.heightBounds.x - margin;
  if (is_sphere()) {
    let r_outer = cfg.eyeM.w + hi_m;
    let span = sphere_shell_span(eye_m, ray_d, r_outer);
    if (span.y <= span.x) { return vec2f(1.0, -1.0); }
    let r_inner = max(cfg.eyeM.w + lo_m, 0.05 * cfg.eyeM.w);
    let inner = sphere_shell_span(eye_m, ray_d, r_inner);
    let t_end = select(span.y, min(span.y, inner.x + 0.02 * cfg.eyeM.w), inner.x > span.x && inner.y > inner.x);
    return vec2f(span.x, t_end);
  }
  let root_span = select(0.0, page_heads[0].origin.z, cfg.atlasInfo.x > 0u);
  let max_dist = max(max(cfg.domainMin.z, root_span) * 1.4, max(24000.0, max(eye_m.z - lo_m, 0.0) * 8.0));
  var t0 = cfg.originM.w;
  var t1 = max_dist;
  if (ray_d.z < -1e-5) {
    if (eye_m.z > hi_m) { t0 = max(t0, (hi_m - eye_m.z) / ray_d.z); }
    t1 = min(t1, (lo_m - eye_m.z) / ray_d.z);
  } else if (ray_d.z > 1e-5) {
    if (eye_m.z > hi_m) { return vec2f(1.0, -1.0); }
    t1 = min(t1, (hi_m - eye_m.z) / ray_d.z);
  } else {
    if (eye_m.z > hi_m) { return vec2f(1.0, -1.0); }
  }
  if (cfg.atlasInfo.x > 0u && sd_wall_count() == 0u) {
    let root = page_heads[0];
    let kind = (root.tag.w >> 8u) & 255u;
    if (kind == 2u && root.origin.z > 0.0) {
      let bmin = root.origin.xy;
      let bmax = bmin + vec2f(root.origin.z);
      if (abs(ray_d.x) > 1e-6) {
        let tx0 = (bmin.x - eye_m.x) / ray_d.x;
        let tx1 = (bmax.x - eye_m.x) / ray_d.x;
        t0 = max(t0, min(tx0, tx1));
        t1 = min(t1, max(tx0, tx1));
      } else if (eye_m.x < bmin.x || eye_m.x > bmax.x) {
        return vec2f(1.0, -1.0);
      }
      if (abs(ray_d.y) > 1e-6) {
        let ty0 = (bmin.y - eye_m.y) / ray_d.y;
        let ty1 = (bmax.y - eye_m.y) / ray_d.y;
        t0 = max(t0, min(ty0, ty1));
        t1 = min(t1, max(ty0, ty1));
      } else if (eye_m.y < bmin.y || eye_m.y > bmax.y) {
        return vec2f(1.0, -1.0);
      }
    }
  }
  return vec2f(t0, t1);
}

fn point_near_any_wall(xy: vec2f) -> bool {
  let count = sd_wall_count();
  if (count == 0u || is_sphere()) { return false; }
  for (var wi = 0u; wi < count; wi++) {
    let bbox = scene_data[sd_wall_head_off(wi)];
    if (xy.x >= bbox.x && xy.x <= bbox.y && xy.y >= bbox.z && xy.y <= bbox.w) { return true; }
  }
  return false;
}

struct GapEval {
  gap_m: f32,
  page: PageData,
  relief: ReliefEval,
  cliff: CliffFace,
  bank: BankEval,
  rock_w: f32,
  hit_wall: bool,
  wall: WallEval,
}

fn eval_surface_gap(world_p: vec3f, fp_m: f32, with_detail: bool) -> GapEval {
  let page = sample_page(world_p, fp_m);
  let alt_m = world_altitude(world_p);
  let slope = length(page.grad_xy);
  let has_walls = sd_wall_count() > 0u && !is_sphere();
  let slope_rock = select(max(page.rock, smoothstep(cfg.rockSlope.x, cfg.rockSlope.y, slope)), page.rock, page.albedo_w > 0.95);
  let rock_w = select(clamp(slope_rock, 0.0, 1.0), 0.0, has_walls);
  let empty_f = PrFace(0.0, 0.0, 0.0, 0u, 0u, 0.0, 0.0);
  var wall = WallEval(1e9, 0u, 0.0, 0.0, 0.0, 0.0, 0.0, 0u, false, 0.0, empty_f, true);
  if (has_walls) {
    wall = eval_walls_gap(world_p, fp_m, with_detail);
  }

  if (!with_detail) {
    let gap_coarse = alt_m - page.height_m;
    let is_w = !wall.is_bbox && wall.gap_m < gap_coarse;
    return GapEval(
      select(gap_coarse, wall.gap_m, is_w),
      page,
      ReliefEval(0.0, page.lost_slope2, 0.0, 0.0, 0.0, 0.0),
      CliffFace(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0),
      BankEval(0.0, 0.0, 1.0, 0.0, 0.0),
      select(rock_w, 1.0, is_w),
      is_w,
      wall,
    );
  }

  let relief = eval_relief(world_p, page, fp_m);
  let bank = eval_stone_bank(world_p, page, fp_m, true);
  let gap_h = alt_m - (page.height_m + relief.delta_m + bank.rise_m);

  var cliff = CliffFace(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  var gap_m = gap_h;
  if (!has_walls && rock_w > 0.01 && cfg.rockBeds.y > 0.001) {
    let inv_norm = 1.0 / sqrt(1.0 + slope * slope);
    let perp_h = gap_h * inv_norm;
    let env_lim = cfg.rockJoints.w * 2.2 + 3.0;
    let env_w = 1.0 - smoothstep(env_lim * 0.65, env_lim, abs(perp_h));
    if (env_w > 0.001) {
      let wall_n = select(vec3f(-page.grad_xy.x, -page.grad_xy.y, 1.0) * inv_norm, world_up(world_p), is_sphere());
      cliff = eval_cliff(world_p, wall_n, fp_m);
      let d_perp = perp_h - rock_w * env_w * cliff.protrude_m;
      gap_m = mix(gap_h, d_perp, rock_w);
    }
  }
  let is_w = has_walls && !wall.is_bbox && wall.gap_m < gap_m;
  return GapEval(select(gap_m, wall.gap_m, is_w), page, relief, cliff, bank, select(rock_w, 1.0, is_w), is_w, wall);
}

fn eval_surface_normal(world_p: vec3f, ev: GapEval, fp_m: f32) -> vec3f {
  if (is_sphere()) {
    // source: analytic cube-sphere bicubic normal avoids float32 ULP quantization on planetary radii
    let unit_p = normalize(world_p);
    var n_base = sphere_page_normal(unit_p, ev.page);
    if (fp_m < 40.0) {
      let eps = clamp(0.45 * fp_m, 0.02, 4.0);
      let t1 = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(unit_p.z) < 0.9), unit_p));
      let t2 = cross(unit_p, t1);
      let r1 = eval_relief(world_p + t1 * eps, ev.page, fp_m).delta_m - eval_relief(world_p - t1 * eps, ev.page, fp_m).delta_m;
      let r2 = eval_relief(world_p + t2 * eps, ev.page, fp_m).delta_m - eval_relief(world_p - t2 * eps, ev.page, fp_m).delta_m;
      n_base = normalize(n_base - (t1 * r1 + t2 * r2) / (2.0 * eps));
    }
    return n_base;
  }
  if (ev.hit_wall) {
    let eps = clamp(0.45 * fp_m, 0.04, 1.2);
    let wi = ev.wall.wall_idx;
    let gx = eval_single_wall(wi, world_p + vec3f(eps, 0.0, 0.0), fp_m, true).gap_m
      - eval_single_wall(wi, world_p - vec3f(eps, 0.0, 0.0), fp_m, true).gap_m;
    let gy = eval_single_wall(wi, world_p + vec3f(0.0, eps, 0.0), fp_m, true).gap_m
      - eval_single_wall(wi, world_p - vec3f(0.0, eps, 0.0), fp_m, true).gap_m;
    let gz = eval_single_wall(wi, world_p + vec3f(0.0, 0.0, eps), fp_m, true).gap_m
      - eval_single_wall(wi, world_p - vec3f(0.0, 0.0, eps), fp_m, true).gap_m;
    let g = vec3f(gx, gy, gz);
    let gl = length(g);
    return select(vec3f(0.0, 0.0, 1.0), g / gl, gl > 1e-6);
  }
  // source: planet-land-2/planet-surfaces/render.ts (e = 0.8 * fp), footprint-scaled gradient prevents distant aliasing
  let eps = max(select(0.45, 0.65, ev.page.albedo_w > 0.95) * fp_m, 0.008);
  let gx = eval_surface_gap(world_p + vec3f(eps, 0.0, 0.0), fp_m, true).gap_m - eval_surface_gap(world_p - vec3f(eps, 0.0, 0.0), fp_m, true).gap_m;
  let gy = eval_surface_gap(world_p + vec3f(0.0, eps, 0.0), fp_m, true).gap_m - eval_surface_gap(world_p - vec3f(0.0, eps, 0.0), fp_m, true).gap_m;
  let gz = eval_surface_gap(world_p + vec3f(0.0, 0.0, eps), fp_m, true).gap_m - eval_surface_gap(world_p - vec3f(0.0, 0.0, eps), fp_m, true).gap_m;
  return normalize(vec3f(gx, gy, max(gz, 0.18 * eps)));
}

struct ShadowEval { vis: f32, steps: u32 }

fn trace_sun_shadow(world_p: vec3f, normal: vec3f, page: PageData, fp_m: f32, from_wall: bool, ignore_seed: u32) -> ShadowEval {
  let sun_dir = cfg.sunDir.xyz;
  if (dot(normal, sun_dir) <= 0.0) { return ShadowEval(0.0, 0u); }
  if (is_sphere() && world_altitude(cfg.eyeM.xyz) > 0.08 * cfg.eyeM.w) {
    return ShadowEval(smoothstep(0.0, 0.06, dot(normal, sun_dir)), 1u);
  }
  var vis = select(stone_shadow_vis(world_p, sun_dir, page, fp_m, ignore_seed), 1.0, from_wall);
  if (vis <= 0.01) { return ShadowEval(0.0, 1u); }

  let sun_r = max(cfg.sunDir.w, 0.00465);
  let margin = max(cfg.rockJoints.w * 2.5, 1.0) + 0.5;
  let root_span_sh = select(0.0, page_heads[0].origin.z, cfg.atlasInfo.x > 0u && !is_sphere());
  let max_t = select(max(14000.0, root_span_sh), 0.25 * cfg.eyeM.w, is_sphere());
  let relief_span = max(cfg.heightBounds.y - cfg.heightBounds.x, 10.0);
  let bias = min(max(fp_m * 1.4, select(0.03, 0.25, from_wall)), relief_span * 0.15);
  let sh_origin = world_p + normal * bias;
  let has_walls = sd_wall_count() > 0u && !is_sphere();
  var t = max(select(0.08, 0.35, from_wall), min(fp_m * 1.8, relief_span * 0.20));
  var steps = 0u;
  for (var i = 0u; i < SHADOW_STEPS; i++) {
    steps = i + 1u;
    let q = sh_origin + sun_dir * t;
    let alt_q = world_altitude(q);
    if (alt_q > cfg.heightBounds.y + margin + 2.0) { break; }
    let fp_s = max(fp_m, t * sun_r * 0.55);
    var w_sh = vec2f(1e9, 1e9);
    if (has_walls) {
      w_sh = eval_walls_ray(q, sun_dir, fp_s, 4.0);
    }
    let near_w = has_walls && w_sh.x < 18.0;
    let loc = locate_page(q, fp_s);
    let blk = block_bound_for(loc);
    let m_blk = block_margin(blk);
    if (use_sub_blocks() && !near_w && alt_q > blk.y + m_blk) {
      let gap_b = alt_q - (blk.y + m_blk);
      var skip_m = gap_b / max(min(cfg.heightBounds.z, 6.0) + 0.5, 1.0);
      if (!is_sphere() && loc.found) {
        let exit_b = block_exit_local(loc, q, sun_dir);
        skip_m = max(skip_m, exit_b);
      }
      if (has_walls) {
        if (w_sh.x < 1e8) { skip_m = min(skip_m, max(w_sh.x * 0.72, 0.5)); }
        if (w_sh.y < 1e8) { skip_m = min(skip_m, max(w_sh.y + 1.0, 1.0)); }
      }
      t += max(skip_m, max(fp_s * 0.75, t * 0.06));
      if (t > max_t) { break; }
      continue;
    }
    let use_det = (t < 45.0 * max(fp_m, 0.06)) || (near_w && t < 800.0);
    let ev = eval_surface_gap(q, fp_s, use_det);
    let pen = clamp(ev.gap_m / max(1.9 * t * sun_r, 0.03) + 0.5, 0.0, 1.0);
    vis = min(vis, pen);
    if (vis <= 0.005) { return ShadowEval(0.0, steps); }
    let lip_sh = select(max(mix(blk.z + 1.05, 3.6, ev.rock_w), 1.20), 2.4, ev.hit_wall);
    let step_m = max(ev.gap_m / lip_sh, max(fp_s * 0.55, t * 0.045));
    t += step_m;
    if (t > max_t) { break; }
  }
  return ShadowEval(vis, steps);
}

struct SkyAO { open: f32, bounce: f32 }

fn eval_sky_ao(world_p: vec3f, normal: vec3f, fp_m: f32, on_wall: bool) -> SkyAO {
  let up = world_up(world_p);
  let tilt_open = 0.5 * (1.0 + clamp(dot(normal, up), -1.0, 1.0));
  if (is_sphere() && world_altitude(cfg.eyeM.xyz) > 0.08 * cfg.eyeM.w) {
    return SkyAO(clamp(tilt_open, 0.15, 1.0), 1.0 - clamp(tilt_open, 0.15, 1.0));
  }
  if (on_wall) {
    let sky_open = clamp(0.28 + 0.62 * tilt_open, 0.14, 0.95);
    return SkyAO(sky_open, clamp(1.0 - sky_open, 0.1, 0.85));
  }
  let h0 = world_altitude(world_p);
  let t1 = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(up.z) < 0.9), up));
  let t2 = cross(up, t1);
  var open_sum = 0.0;
  var bounce_sum = 0.0;
  for (var w = 0u; w < 6u; w++) {
    let ang = 6.2831853 * (f32(w) + 0.5) / 6.0;
    let dir_h = t1 * cos(ang) + t2 * sin(ang);
    var max_sin = 0.0;
    var dist_m = max(fp_m * 3.0, 0.4);
    for (var s = 0u; s < 5u; s++) {
      let q = world_p + dir_h * dist_m;
      let hq = sample_page(q, dist_m * 0.25).height_m;
      let rise = hq - h0;
      if (rise > 0.0) {
        let sn = rise / sqrt(rise * rise + dist_m * dist_m);
        max_sin = max(max_sin, sn);
      }
      dist_m *= 3.2;
    }
    let blocked = max_sin * max_sin;
    open_sum += 1.0 - blocked;
    let faces_sun = max(dot(-dir_h, cfg.sunDir.xyz), 0.0);
    bounce_sum += blocked * (0.35 + 0.65 * faces_sun);
  }
  let sky_open = clamp(mix(tilt_open, open_sum / 6.0, 0.85), 0.05, 1.0);
  let bounce = clamp(bounce_sum / 6.0, 0.0, 0.9);
  return SkyAO(sky_open, bounce);
}

fn pack_rgba8_alpha(rgb_srgb: vec3f, alpha_u8: u32) -> u32 {
  let r = u32(clamp(rgb_srgb.r, 0.0, 1.0) * 255.0 + 0.5);
  let g = u32(clamp(rgb_srgb.g, 0.0, 1.0) * 255.0 + 0.5);
  let b = u32(clamp(rgb_srgb.b, 0.0, 1.0) * 255.0 + 0.5);
  return r | (g << 8u) | (b << 16u) | ((alpha_u8 & 255u) << 24u);
}

fn pack_rgba8(rgb_srgb: vec3f) -> u32 {
  return pack_rgba8_alpha(rgb_srgb, 255u);
}

fn heat_ramp(v: f32) -> vec3f {
  let x = clamp(v, 0.0, 1.0);
  let r = clamp(1.5 - abs(4.0 * x - 3.0), 0.0, 1.0);
  let g = clamp(1.5 - abs(4.0 * x - 2.0), 0.0, 1.0);
  let b = clamp(1.5 - abs(4.0 * x - 1.0), 0.0, 1.0);
  return vec3f(r, g, b);
}

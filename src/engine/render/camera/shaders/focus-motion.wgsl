struct FocusMotionParams {
  size: vec2u,
  stride: u32,
  flags: u32,
  focus: vec4f,
  aperture: vec4f,
  pupil: vec4f,
  cat_eye: vec4f,
  motion: vec4f,
  reserved: vec4f,
}

@group(0) @binding(0) var<uniform> params: FocusMotionParams;
@group(0) @binding(1) var<storage, read> plane_in: array<vec4f>;
@group(0) @binding(2) var<storage, read> aux_in: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> plane_out: array<vec4f>;

const PI_F = 3.14159265359;
const GOLDEN_ANGLE = 2.39996322973;

fn signed_coc_px(depth_m: f32) -> f32 {
  let focus_m = params.focus.x;
  let focal_mm = params.focus.y;
  let f_num = params.focus.z;
  let pitch_mm = params.focus.w;
  let focal_m = focal_mm * 1e-3;
  if (!(focal_m > 0.0 && f_num > 0.0) || focus_m > 1e20) {
    if (depth_m > 1e20 || !(focal_m > 0.0 && f_num > 0.0)) { return 0.0; }
    let coc_mm = -(focal_mm * focal_m) / (f_num * max(depth_m, focal_m * 1.01));
    return clamp(0.5 * coc_mm / pitch_mm, -params.pupil.z, params.pupil.z);
  }
  let focus_safe = max(focus_m, focal_m * 1.02);
  let denom = f_num * (focus_safe - focal_m);
  var coc_mm = 0.0;
  if (depth_m > 1e20) {
    coc_mm = (focal_mm * focal_m) / denom;
  } else {
    let depth_safe = max(depth_m, focal_m * 1.01);
    coc_mm = ((focal_mm * focal_m) / denom) * ((depth_safe - focus_safe) / depth_safe);
  }
  return clamp(0.5 * coc_mm / pitch_mm, -params.pupil.z, params.pupil.z);
}

fn aperture_pupil_weight(dx_norm: f32, dy_norm: f32, field_x: f32, field_y: f32) -> f32 {
  var x = dx_norm;
  var y = dy_norm;
  let field_r2 = field_x * field_x + field_y * field_y;
  let swirl = params.pupil.x;
  if (swirl > 0.0 && field_r2 > 1e-6) {
    let field_r = sqrt(field_r2);
    let cos_phi = field_x / field_r;
    let sin_phi = field_y / field_r;
    let radial = x * cos_phi + y * sin_phi;
    let tang = -x * sin_phi + y * cos_phi;
    let squeeze = 1.0 + swirl * min(1.5, field_r2) * 0.85;
    let stretch = 1.0 / sqrt(squeeze);
    x = radial * squeeze * cos_phi - tang * stretch * sin_phi;
    y = radial * squeeze * sin_phi + tang * stretch * cos_phi;
  }
  let r = length(vec2f(x, y));
  if (r > 1.05) { return 0.0; }
  if (params.pupil.y > 0.0 && r < params.pupil.y) { return 0.0; }

  var boundary = 1.0;
  let wide_open = params.aperture.x;
  let blades = params.aperture.y;
  let f_num = params.focus.z;
  if (blades >= 3.0 && f_num > wide_open * 1.02) {
    let sector = (2.0 * PI_F) / blades;
    let angle = atan2(y, x) - params.aperture.z;
    let wrapped = angle - sector * floor(angle / sector) - 0.5 * sector;
    let poly_r = cos(0.5 * sector) / max(0.2, cos(wrapped));
    let stop_ratio = clamp((f_num / wide_open - 1.0) / 0.6, 0.0, 1.0);
    let straight = stop_ratio * (1.0 - clamp(params.aperture.w, 0.0, 1.0));
    boundary = 1.0 + straight * (poly_r - 1.0);
  }
  if (r > boundary) { return 0.0; }

  if (params.cat_eye.y > 0.0 && field_r2 > 1e-6) {
    let stop_scale = max(1.0, f_num / max(0.5, wide_open));
    let front_r = params.cat_eye.y * stop_scale;
    let rear_r = params.cat_eye.w * stop_scale;
    let df = length(vec2f(dx_norm - params.cat_eye.x * field_x, dy_norm - params.cat_eye.x * field_y));
    let dr = length(vec2f(dx_norm - params.cat_eye.z * field_x, dy_norm - params.cat_eye.z * field_y));
    if (df > front_r || dr > rear_r) { return 0.0; }
  }
  return clamp((boundary - r) * 8.0, 0.0, 1.0);
}

fn fetch_bilinear(fx: f32, fy: f32) -> vec3f {
  let max_x = f32(params.size.x - 1u);
  let max_y = f32(params.size.y - 1u);
  let cx = clamp(fx, 0.0, max_x);
  let cy = clamp(fy, 0.0, max_y);
  let x0 = u32(floor(cx));
  let y0 = u32(floor(cy));
  let x1 = min(params.size.x - 1u, x0 + 1u);
  let y1 = min(params.size.y - 1u, y0 + 1u);
  let tx = cx - f32(x0);
  let ty = cy - f32(y0);
  let c00 = plane_in[y0 * params.stride + x0].rgb;
  let c10 = plane_in[y0 * params.stride + x1].rgb;
  let c01 = plane_in[y1 * params.stride + x0].rgb;
  let c11 = plane_in[y1 * params.stride + x1].rgb;
  return mix(mix(c00, c10, tx), mix(c01, c11, tx), ty);
}

@compute @workgroup_size(8, 8)
fn camera_focus_motion(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.size.x || y >= params.size.y) { return; }
  let idx = y * params.stride + x;
  let half_w = 0.5 * f32(params.size.x - 1u);
  let half_h = 0.5 * f32(params.size.y - 1u);
  let inv_breath = 1.0 / max(params.pupil.w, 0.5);
  let base_x = (f32(x) - half_w) * inv_breath + half_w;
  let base_y = (f32(y) - half_h) * inv_breath + half_h;
  let near_x = u32(clamp(floor(base_x + 0.5), 0.0, f32(params.size.x - 1u)));
  let near_y = u32(clamp(floor(base_y + 0.5), 0.0, f32(params.size.y - 1u)));
  let aux = aux_in[near_y * params.stride + near_x];

  var color = fetch_bilinear(base_x, base_y);

  if ((params.flags & 2u) != 0u) {
    let mdx = aux.z * params.motion.x + params.motion.y;
    let mdy = aux.w * params.motion.x + params.motion.z;
    let dist = length(vec2f(mdx, mdy));
    if (dist >= 0.25) {
      let taps = min(15, max(3, i32(ceil(dist * 2.0))));
      var sum = vec3f(0.0);
      for (var s = 0; s < taps; s++) {
        let t = (f32(s) + 0.5) / f32(taps) - 0.5;
        sum += fetch_bilinear(base_x - mdx * t, base_y - mdy * t);
      }
      color = sum / f32(taps);
    }
  }

  if ((params.flags & 1u) != 0u) {
    let coc_c = signed_coc_px(aux.x);
    let abs_c = abs(coc_c);
    let gather_r = max(abs_c, 0.0);
    if (gather_r >= 0.45) {
      let norm_r = max(1.0, length(vec2f(half_w + 0.5, half_h + 0.5)));
      let field_x = (f32(x) - half_w) / norm_r;
      let field_y = (f32(y) - half_h) / norm_r;
      let taps = 49;
      var accum = color * 0.25;
      var w_sum = 0.25;
      for (var k = 0; k < taps; k++) {
        let frac = sqrt((f32(k) + 0.5) / f32(taps));
        let ang = f32(k) * GOLDEN_ANGLE;
        let dx_n = frac * cos(ang);
        let dy_n = frac * sin(ang);
        let pw = aperture_pupil_weight(dx_n, dy_n, field_x, field_y);
        if (pw <= 0.0) { continue; }
        let sx = base_x + dx_n * gather_r;
        let sy = base_y + dy_n * gather_r;
        let ix = u32(clamp(floor(sx + 0.5), 0.0, f32(params.size.x - 1u)));
        let iy = u32(clamp(floor(sy + 0.5), 0.0, f32(params.size.y - 1u)));
        let q_depth = aux_in[iy * params.stride + ix].x;
        let coc_q = signed_coc_px(q_depth);
        let is_sharp_fg = (abs(coc_q) < 0.7) && (q_depth < aux.x * 0.95) && (coc_c > 0.35);
        if (is_sharp_fg) { continue; }
        let rad_fit = clamp(abs(coc_q) / max(gather_r * frac, 0.5), 0.0, 1.0);
        let w = pw * mix(0.35, 1.0, rad_fit);
        accum += fetch_bilinear(sx, sy) * w;
        w_sum += w;
      }
      color = accum / max(w_sum, 1e-6);
    }
  }

  plane_out[idx] = vec4f(max(color, vec3f(0.0)), 1.0);
}

struct BokehParams {
  size: vec2u,
  stride: u32,
  level: u32,
  src_size: vec2u,
  dst_size: vec2u,
  focus: vec4f,
  aperture: vec4f,
  pupil: vec4f,
  cat_eye: vec4f,
  aberration: vec4f,
  mould: vec4f,
}

@group(0) @binding(0) var<uniform> params: BokehParams;
@group(0) @binding(1) var<storage, read> buf_a: array<vec4f>;
@group(0) @binding(2) var<storage, read> buf_b: array<vec4f>;
@group(0) @binding(3) var<storage, read> buf_c: array<vec4f>;
@group(0) @binding(4) var<storage, read> buf_d: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> out_buf: array<vec4f>;

const PI_F = 3.14159265359;
const BOKEH_BASE = 9.0;
const BOKEH_REACH = 14;
const BOKEH_LEVELS = 3u;

fn bokeh_signed_coc_px(depth_m: f32) -> f32 {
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

fn bokeh_goes(r: f32) -> f32 {
  return smoothstep(0.25, 0.75, abs(r));
}

fn bokeh_takes(r: f32, lvl: u32) -> f32 {
  let t = clamp(log2(max(r, 1e-3) / BOKEH_BASE), 0.0, f32(BOKEH_LEVELS - 1u));
  return max(1.0 - abs(t - f32(lvl)), 0.0);
}

fn bokeh_blade_boundary(x: f32, y: f32) -> f32 {
  let wide_open = params.aperture.x;
  let blades = params.aperture.y;
  let f_num = params.focus.z;
  if (blades < 2.5 || f_num <= wide_open * 1.02) { return 1.0; }
  let sector = (2.0 * PI_F) / blades;
  let angle = atan2(y, x) - params.aperture.z;
  let wrapped = angle - sector * floor(angle / sector) - 0.5 * sector;
  let half_s = 0.5 * sector;
  let poly_r = sqrt(PI_F / (blades * tan(half_s))) / max(0.2, cos(wrapped));
  let stop_ratio = clamp((f_num / wide_open - 1.0) / 0.55, 0.0, 1.0);
  let blade_arc_ratio = params.aperture.w;
  let curve_eff = select(0.0, clamp((wide_open / f_num) / max(blade_arc_ratio, 1.0), 0.0, 1.0), blade_arc_ratio > 0.0 && blade_arc_ratio < 50.0);
  let straight = stop_ratio * (1.0 - curve_eff);
  return 1.0 + straight * (poly_r - 1.0);
}

fn bokeh_pupil_rgb(
  dx_norm: f32,
  dy_norm: f32,
  field_x: f32,
  field_y: f32,
  signed_side: f32,
  radius_tex: f32,
) -> vec3f {
  var x = dx_norm * signed_side;
  var y = dy_norm * signed_side;
  let field_r2 = field_x * field_x + field_y * field_y;
  let swirl = params.pupil.x;
  if (swirl > 0.0 && field_r2 > 1e-6) {
    let field_r = sqrt(field_r2);
    let cos_phi = field_x / field_r;
    let sin_phi = field_y / field_r;
    let radial = x * cos_phi + y * sin_phi;
    let tang = -x * sin_phi + y * cos_phi;
    let squeeze = 1.0 + swirl * min(1.5, field_r2) * 0.72;
    let stretch = 1.0 / sqrt(squeeze);
    x = radial * squeeze * cos_phi - tang * stretch * sin_phi;
    y = radial * squeeze * sin_phi + tang * stretch * cos_phi;
  }

  let r = length(vec2f(x, y));
  if (r > 1.25) { return vec3f(0.0); }

  let boundary = bokeh_blade_boundary(x, y);
  let aa = max(0.04, 1.0 / max(radius_tex, 1.0));
  let lca = params.aberration.y * signed_side;
  let r_rgb = vec3f(r / max(0.75, 1.0 - lca), r / max(0.75, 1.0 + lca * 0.5), r / max(0.75, 1.0 - lca * 0.85));
  var mask = smoothstep(vec3f(boundary + aa), vec3f(boundary - aa), r_rgb);

  let inner = params.pupil.y;
  if (inner > 0.01) {
    let hole = smoothstep(vec3f(inner - aa), vec3f(inner + aa), r_rgb);
    mask *= hole;
  }

  if (params.cat_eye.y > 0.0 && field_r2 > 1e-6) {
    let f_num = params.focus.z;
    let wide_open = max(0.5, params.aperture.x);
    let stop_scale = max(1.0, f_num / wide_open);
    let front_r = params.cat_eye.y * stop_scale;
    let rear_r = params.cat_eye.w * stop_scale;
    let df = length(vec2f(dx_norm * signed_side - params.cat_eye.x * field_x, dy_norm * signed_side - params.cat_eye.x * field_y));
    let dr = length(vec2f(dx_norm * signed_side - params.cat_eye.z * field_x, dy_norm * signed_side - params.cat_eye.z * field_y));
    let cat_w = smoothstep(front_r + aa, front_r - aa, df) * smoothstep(rear_r + aa, rear_r - aa, dr);
    mask *= cat_w;
  }

  if (max(mask.r, max(mask.g, mask.b)) <= 1e-5) { return vec3f(0.0); }

  let rho = clamp(r / max(boundary, 0.2), 0.0, 1.0);
  let rho2 = rho * rho;
  let sa = clamp(params.aberration.x * signed_side, -0.95, 0.95);
  var profile = 1.0;
  if (sa < 0.0) {
    let k = -sa;
    profile = (1.0 - 0.58 * k) + 1.16 * k * rho2 * rho2 + 0.36 * k * exp(-pow((rho - 0.92) / 0.09, 2.0));
  } else if (sa > 0.0) {
    profile = (1.0 + 0.55 * sa) * exp(-1.15 * sa * rho2);
  }

  let mould_amp = params.mould.x;
  let mould_cycles = params.mould.y;
  if (mould_amp > 1e-4 && mould_cycles > 0.5) {
    profile *= 1.0 + clamp(mould_amp * 4.5, 0.0, 0.28) * cos(2.0 * PI_F * mould_cycles * rho2);
  }

  let inner_area = max(0.2, 1.0 - inner * inner);
  let norm_area = PI_F * max(radius_tex * radius_tex, 0.25) * inner_area;
  return mask * (max(profile, 0.05) / norm_area);
}

fn fetch_bilinear_b(w: u32, h: u32, stride_px: u32, fx: f32, fy: f32) -> vec4f {
  let cx = clamp(fx, 0.0, f32(w - 1u));
  let cy = clamp(fy, 0.0, f32(h - 1u));
  let x0 = u32(floor(cx));
  let y0 = u32(floor(cy));
  let x1 = min(w - 1u, x0 + 1u);
  let y1 = min(h - 1u, y0 + 1u);
  let tx = cx - f32(x0);
  let ty = cy - f32(y0);
  let c00 = buf_b[y0 * stride_px + x0];
  let c10 = buf_b[y0 * stride_px + x1];
  let c01 = buf_b[y1 * stride_px + x0];
  let c11 = buf_b[y1 * stride_px + x1];
  return mix(mix(c00, c10, tx), mix(c01, c11, tx), ty);
}

@compute @workgroup_size(8, 8)
fn bokeh_apart_behind(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.size.x || y >= params.size.y) { return; }
  let idx = y * params.stride + x;
  let r = bokeh_signed_coc_px(buf_b[idx].x);
  let w = select(0.0, bokeh_goes(r), r > 0.0);
  let c = max(buf_a[idx].rgb, vec3f(0.0)) * w;
  out_buf[y * params.dst_size.x + x] = vec4f(c, w);
}

@compute @workgroup_size(8, 8)
fn bokeh_apart_before(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.size.x || y >= params.size.y) { return; }
  let idx = y * params.stride + x;
  let r = bokeh_signed_coc_px(buf_b[idx].x);
  let w = select(0.0, bokeh_goes(r), r < 0.0);
  let c = max(buf_a[idx].rgb, vec3f(0.0)) * w;
  out_buf[y * params.dst_size.x + x] = vec4f(c, w);
}

@compute @workgroup_size(8, 8)
fn bokeh_apart_radii(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.size.x || y >= params.size.y) { return; }
  let idx = y * params.stride + x;
  let r = bokeh_signed_coc_px(buf_b[idx].x);
  let w = bokeh_goes(r);
  let r_beh = select(0.0, r * w, r > 0.0);
  let r_bef = select(0.0, -r * w, r < 0.0);
  out_buf[y * params.dst_size.x + x] = vec4f(r_beh, r_bef, buf_b[idx].x, r);
}

@compute @workgroup_size(8, 8)
fn bokeh_coarser(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.dst_size.x || y >= params.dst_size.y) { return; }
  let sx = params.src_size.x;
  let sy = params.src_size.y;
  var sum = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let qx = min(2u * x + (k & 1u), sx - 1u);
    let qy = min(2u * y + (k >> 1u), sy - 1u);
    sum += buf_a[qy * sx + qx];
  }
  out_buf[y * params.dst_size.x + x] = 0.25 * sum;
}

@compute @workgroup_size(8, 8)
fn bokeh_spread_layer(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  let w_lvl = params.dst_size.x;
  let h_lvl = params.dst_size.y;
  if (x >= w_lvl || y >= h_lvl) { return; }

  let lvl = params.level;
  let scale = exp2(f32(lvl));
  let is_before = params.mould.z > 0.5;
  let signed_side = select(1.0, -1.0, is_before);

  let half_w = 0.5 * f32(params.size.x);
  let half_h = 0.5 * f32(params.size.y);
  let norm_r = max(1.0, length(vec2f(half_w, half_h)));
  let field_x = ((f32(x) + 0.5) * scale - half_w) / norm_r;
  let field_y = ((f32(y) + 0.5) * scale - half_h) / norm_r;

  var acc_rgb = vec3f(0.0);
  var acc_w = 0.0;

  let max_x = i32(w_lvl) - 1;
  let max_y = i32(h_lvl) - 1;

  for (var oy = -BOKEH_REACH; oy <= BOKEH_REACH; oy++) {
    let qy = clamp(i32(y) - oy, 0, max_y);
    let row = u32(qy) * w_lvl;
    for (var ox = -BOKEH_REACH; ox <= BOKEH_REACH; ox++) {
      let qx = clamp(i32(x) - ox, 0, max_x);
      let q_idx = row + u32(qx);
      let src = buf_a[q_idx];
      if (src.w <= 1e-5) { continue; }
      let rad_pair = buf_b[q_idx];
      let r_raw = select(rad_pair.x, rad_pair.y, is_before) / max(src.w, 1e-6);
      let share = bokeh_takes(r_raw, lvl);
      if (share <= 1e-4) { continue; }
      let r_tex = min(r_raw / scale, f32(BOKEH_REACH));
      if (r_tex < 0.2) { continue; }
      let dist = length(vec2f(f32(ox), f32(oy)));
      if (dist > r_tex * 1.25 + 1.0) { continue; }
      let pw = bokeh_pupil_rgb(f32(ox) / r_tex, f32(oy) / r_tex, field_x, field_y, signed_side, r_tex);
      let pw_mean = (pw.r + pw.g + pw.b) / 3.0;
      if (pw_mean <= 1e-7) { continue; }
      acc_rgb += src.rgb * pw * share;
      acc_w += src.w * pw_mean * share;
    }
  }

  out_buf[y * w_lvl + x] = vec4f(acc_rgb, acc_w);
}

@compute @workgroup_size(8, 8)
fn bokeh_accumulate_level(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.size.x || y >= params.size.y) { return; }
  let scale = exp2(f32(params.level));
  let fx = (f32(x) + 0.5) / scale - 0.5;
  let fy = (f32(y) + 0.5) / scale - 0.5;
  let sample_v = fetch_bilinear_b(params.src_size.x, params.src_size.y, params.src_size.x, fx, fy);
  let prev = buf_a[y * params.size.x + x];
  out_buf[y * params.size.x + x] = prev + sample_v;
}

@compute @workgroup_size(8, 8)
fn bokeh_together(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.size.x || y >= params.size.y) { return; }
  let idx_plane = y * params.stride + x;
  let idx_dense = y * params.size.x + x;

  let own = max(buf_a[idx_plane].rgb, vec3f(0.0));
  let a = buf_b[idx_dense];
  let b = buf_c[idx_dense];
  let coc = buf_d[idx_dense].w;
  let w = bokeh_goes(coc);
  let hides = clamp(b.w, 0.0, 1.0);

  if (w <= 0.0 && hides < 1e-3) {
    out_buf[idx_plane] = vec4f(own, 1.0);
    return;
  }

  let blurred_bg = a.rgb / max(a.w, 1e-4);
  var ground = own;
  var known = 1.0;
  if (coc > 0.0) {
    ground = mix(own, blurred_bg, w * select(0.0, 1.0, a.w > 1e-4));
  } else if (coc < 0.0) {
    known = 1.0 - w;
    if (a.w > 1e-3) {
      ground = mix(own, blurred_bg, w);
      known = mix(1.0, smoothstep(0.0, 0.25, a.w), w);
    }
  }
  let blurred_fg = b.rgb / max(b.w, 1e-4);
  let shown = (blurred_fg * hides + (1.0 - hides) * known * ground) / max(hides + (1.0 - hides) * known, 1e-4);
  out_buf[idx_plane] = vec4f(max(shown, vec3f(0.0)), 1.0);
}

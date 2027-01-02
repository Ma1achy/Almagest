// #import ../shaders/early-noise.wgsl
// source: cloud/cmb foreground.py (_march), sheets.py (mollweide); kpc
struct ForegroundParams {
  observer_kpc: vec4f,
  disc: vec4f,
  spiral: vec4f,
  limits: vec4f,
  grid: vec4f,
  shells: array<vec4f, 4>,
  shell_amp: vec4f,
  shell_width: vec4f,
}

@group(0) @binding(0) var<uniform> fg: ForegroundParams;
@group(0) @binding(1) var<storage, read> ray_dirs: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> columns_out: array<vec4f>;

const PI_FG: f32 = 3.14159265359;

fn mollweide_dir(px: f32, py: f32, width: f32, height: f32) -> vec4f {
  let x = ((px + 0.5) / width * 2.0 - 1.0) * 1.01;
  let y = -((py + 0.5) / height * 2.0 - 1.0) * 1.01;
  let r2 = x * x + y * y;
  let mask = clamp((1.0 - sqrt(r2)) * width * 0.5, 0.0, 1.0);
  if (mask <= 0.0) { return vec4f(0.0, 0.0, 1.0, 0.0); }
  let t = asin(clamp(y, -1.0, 1.0));
  let lat = asin(clamp((2.0 * t + sin(2.0 * t)) / PI_FG, -1.0, 1.0));
  let lon = clamp(-PI_FG * x / max(cos(t), 1e-6), -PI_FG, PI_FG);
  let cl = cos(lat);
  return vec4f(-cl * cos(lon), -cl * sin(lon), sin(lat), mask);
}

@compute @workgroup_size(8, 8)
fn cs_foreground(@builtin(global_invocation_id) gid: vec3u) {
  let width = u32(fg.grid.x);
  let height = u32(fg.grid.y);
  if (gid.x >= width || gid.y >= height) { return; }
  let idx = gid.y * width + gid.x;

  var dir = vec3f(0.0, 0.0, 1.0);
  var mask = 1.0;
  if (fg.grid.w > 0.5) {
    let r = ray_dirs[idx];
    dir = r.xyz;
    mask = r.w;
  } else {
    let m = mollweide_dir(f32(gid.x), f32(gid.y), f32(width), f32(height));
    dir = m.xyz;
    mask = m.w;
  }
  if (mask <= 0.0) {
    columns_out[idx] = vec4f(0.0, 0.0, 0.0, 0.0);
    return;
  }

  let steps = u32(fg.limits.z);
  let seed = i32(fg.limits.w);
  let pix = fg.grid.z;
  let r_obs = fg.observer_kpc.x;
  let z_obs = fg.observer_kpc.z;
  let s_start = fg.limits.x;
  let s_end = fg.limits.y;
  let g_step = pow(s_end / s_start, 1.0 / f32(steps)) - 1.0;
  let jitter = f32(early_hash(i32(idx), 7, 3, seed)) / 4294967296.0;
  var s = s_start * (1.0 + g_step * (jitter - 0.5));

  var dust_col = 0.0;
  var ff_col = 0.0;
  var sync_col = 0.0;
  let shell_count = u32(fg.observer_kpc.w);
  let scale_r = fg.disc.x;
  let dust_h = fg.disc.y;
  let bubble_r = fg.disc.z;
  let bubble_depth = fg.disc.w;
  let arm_count = fg.spiral.x;
  let arm_pitch = fg.spiral.y;
  let arm_ref_r = fg.spiral.z;
  let arm_strength = fg.spiral.w;

  for (var q = 0u; q < steps; q++) {
    let ds = s * g_step;
    let x = r_obs + dir.x * s;
    let y = fg.observer_kpc.y + dir.y * s;
    let z = z_obs + dir.z * s;
    let rad = sqrt(x * x + y * y);
    let az = abs(z);
    if (az > 7.0 || rad > 18.0) { break; }

    let ph = atan2(y, x);
    let oc = clamp(log2(0.35 / (pix * s + 1e-4)), 1.0, 9.0);
    let wob = 0.35 * fbm(vec3f(x * 0.5, y * 0.5, 0.0), seed + 40, 3.0, 0.55);
    let arm_phase = cos(arm_count * (ph - log(max(rad, 0.3) / arm_ref_r) / arm_pitch + wob * 0.4));
    let arm = exp(arm_strength * (arm_phase - 1.0));
    let disc = exp(-(rad - r_obs) / scale_r) * min(1.0, (rad / scale_r) * (rad / scale_r));
    let dx_b = x - r_obs;
    let dy_b = y - fg.observer_kpc.y;
    let dz_b = z * 0.6;
    let hole = 1.0 - bubble_depth * exp(-(dx_b * dx_b + dy_b * dy_b + dz_b * dz_b) / (bubble_r * bubble_r));
    let zz = dust_h * (1.0 + 0.04 * pow(max(rad - 8.0, 0.0), 1.5));

    if (az < 1.6) {
      let t = fbm(vec3f(x * 2.9, y * 2.9, z * 4.0), seed, oc, 0.62);
      let t2 = fbm(vec3f(x * 0.9 + 3.0, y * 0.9, z * 1.4), seed + 60, min(oc + 1.5, 5.0), 0.6);
      let rg = 1.0 - min(1.0, abs(fbm(vec3f(x * 3.6 + 1.0, y * 3.6, z * 5.0), seed + 90, max(oc - 1.0, 1.0), 0.58)) * 1.1);
      let v = exp(0.8 * t + 0.5 * t2 + 1.3 * rg * rg - 1.0);
      let lay = exp(-0.5 * (z / zz) * (z / zz)) + 0.05 * exp(-az / 0.35);
      dust_col += ds * disc * (0.25 + 1.5 * arm) * hole * lay * v;

      let e = fbm(vec3f(x * 1.7 + 9.0, y * 1.7, z * 2.6), seed + 20, min(oc, 7.0), 0.55);
      let hii = exp(1.5 * e - 1.1 + 0.7 * t);
      ff_col += ds * disc * (0.05 + 2.2 * arm * arm) * hole * (exp(-0.5 * (z / 0.055) * (z / 0.055)) * hii + 0.02 * exp(-az / 0.5) * exp(0.5 * e));
    }

    let b = fbm(vec3f(x * 0.35, y * 0.35, z * 0.5), seed + 30, min(oc, 5.0), 0.6);
    var c = exp(-(rad - r_obs) / 5.0) * (0.6 * exp(-az / 0.25) * (0.5 + arm) + 0.17 * exp(-az / 1.4));
    for (var i = 0u; i < shell_count; i++) {
      let sh = fg.shells[i];
      let sr = length(vec3f(x - sh.x, y - sh.y, z - sh.z));
      let w_sh = fg.shell_width[i];
      if (abs(sr - sh.w) < 8.0 * w_sh + 0.08 * sh.w) {
        let k = fbm(vec3f(x * 6.0, y * 6.0, z * 6.0), seed + 70 + i32(i), min(oc, 4.0), 0.5);
        let fade = exp(-max(az - 0.12, 0.0) / 0.10);
        let dr = (sr - sh.w * (1.0 + 0.035 * k)) / w_sh;
        c += fg.shell_amp[i] * fade * exp(-dr * dr) * exp(0.9 * k - 0.4);
      }
    }
    sync_col += ds * c * exp(0.45 * b);
    s += ds;
  }

  columns_out[idx] = vec4f(dust_col, ff_col, sync_col, mask);
}

// #import ./bindings.wgsl

// Pixel <-> world-direction mapping for the display camera, the camera-centred sky shells and the observer
// context (inside the disc or not). Future O stage: scene (sky-layer geometry).

fn sky_focal_and_pan_px() -> vec3<f32> {
  let is_pinhole = obs.reserved0.x > 0.5;
  if (is_pinhole) {
    return vec3<f32>(max(obs.reserved0.y, 128.0), 0.0, 0.0);
  }
  let s_px = max(obs.cam_r2.w, 1e-4);
  let f_eq = max(s_px * 14.0, 128.0);
  let pan_gal = vec3<f32>(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let pan_vx = dot(obs.cam_r0.xyz, pan_gal) * s_px;
  let pan_vy = dot(obs.cam_r1.xyz, pan_gal) * s_px;
  return vec3<f32>(f_eq, pan_vx, pan_vy);
}

struct ShellHit3D {
  u_dir: vec3<f32>,
  eye_eff: vec3<f32>,
  persp_scale: f32,
  t_hit: f32,
}

fn intersect_world_shell_3d_ex(
  eye_world: vec3<f32>,
  ray_dir: vec3<f32>,
  r_shell: f32,
  use_near_root: bool,
) -> ShellHit3D {
  if (r_shell >= 1e5) {
    return ShellHit3D(ray_dir, vec3<f32>(0.0), 1.0, 1e6);
  }
  if (use_near_root) {
    let e2_true = dot(eye_world, eye_world);
    let r_pad = r_shell + 0.35;
    if (e2_true <= r_pad * r_pad) {
      return ShellHit3D(ray_dir, eye_world, 1.0, -1.0);
    }
    let b_n = dot(eye_world, ray_dir);
    let c_n = e2_true - r_shell * r_shell;
    let disc = b_n * b_n - c_n;
    if (disc <= 1e-5) {
      return ShellHit3D(ray_dir, eye_world, 1.0, -1.0);
    }
    let t_near = -b_n - sqrt(disc);
    if (t_near <= 0.25) {
      return ShellHit3D(ray_dir, eye_world, 1.0, -1.0);
    }
    let u_near = normalize(eye_world + t_near * ray_dir);
    let persp_near = clamp(r_shell / max(t_near, 0.28 * r_shell), 0.62, 2.55);
    return ShellHit3D(u_near, eye_world, persp_near, t_near);
  }
  let max_e = 0.45 * r_shell;
  let e2 = dot(eye_world, eye_world);
  let eye_eff = eye_world * inverseSqrt(1.0 + e2 / max(max_e * max_e, 1e-4));
  let b = dot(eye_eff, ray_dir);
  let c = dot(eye_eff, eye_eff) - r_shell * r_shell;
  let t_hit = -b + sqrt(max(b * b - c, 1e-4));
  let u_dir = normalize(eye_eff + t_hit * ray_dir);
  let persp_scale = clamp(r_shell / max(t_hit, 0.28 * r_shell), 0.58, 2.55);
  return ShellHit3D(u_dir, eye_eff, persp_scale, t_hit);
}

fn intersect_world_shell_3d(eye_world: vec3<f32>, ray_dir: vec3<f32>, r_shell: f32) -> ShellHit3D {
  return intersect_world_shell_3d_ex(eye_world, ray_dir, r_shell, false);
}

fn pixel_to_world_dir(p_px: vec2<f32>) -> vec3<f32> {
  let cx = obs.cam_r0.w;
  let cy = obs.cam_r1.w;
  let fp = sky_focal_and_pan_px();
  let dv = normalize(vec3<f32>((p_px.x - cx + fp.y) / fp.x, (p_px.y - cy + fp.z) / fp.x, -1.0));
  return normalize(
    vec3<f32>(
      dot(obs.inv_cam_r0.xyz, dv),
      dot(obs.inv_cam_r1.xyz, dv),
      dot(obs.inv_cam_r2.xyz, dv),
    ),
  );
}

fn world_dir_to_pixel(s_dir: vec3<f32>) -> vec3<f32> {
  let sv = vec3<f32>(
    dot(obs.cam_r0.xyz, s_dir),
    dot(obs.cam_r1.xyz, s_dir),
    dot(obs.cam_r2.xyz, s_dir),
  );
  if (sv.z >= -0.04) {
    return vec3<f32>(-1e6, -1e6, -1.0);
  }
  let fp = sky_focal_and_pan_px();
  let inv_z = 1.0 / (-sv.z);
  return vec3<f32>(
    obs.cam_r0.w - fp.y + fp.x * sv.x * inv_z,
    obs.cam_r1.w - fp.z + fp.x * sv.y * inv_z,
    -sv.z,
  );
}

fn observer_in_disc_weight(eye_3d: vec3<f32>) -> f32 {
  let eye_r = length(eye_3d);
  // Physically grounded 3D observer location:
  // - Outside the galaxy (`eye_r > 3.2 h_R` or high above the disc `|eye_z| > 0.85 h_R`), the camera is in 3D
  //   intergalactic/intragroup space: NO giant Milky Way spiky foreground stars float around the galaxy in 3D!
  //   Instead, subtle 3D outer-halo / intragroup pinpoint stars (`R = 16 & 34 h_R`) + 3D Local-Group galaxies (`sh0_group`)
  //   provide rich multi-depth 3D parallax around the galaxy!
  // - ONLY when the camera physically enters the galaxy's stellar disc/bulge (`in_disc_w -> 1`, e.g. S5 Milky-Way-like
  //   views inside the plane!), nearby 3D in-galaxy stars surround the camera with bright near-field diffraction spikes!
  // - When `mode_b_active` is enabled ("View as SDSS / DECaLS / HST / JWST / Euclid / Roman"), the telescope observes
  //   from Earth/L2 through our Milky Way foreground, enabling the foreground Milky Way star & IFN cirrus layers!
  let r_cyl_eye = length(eye_3d.xy);
  let z_eff_eye = mix(abs(eye_3d.z), eye_r * 0.30, clamp(u_sky.artefact_cfg.z, 0.0, 1.0));
  let u_in_r = 1.0 - smoothstep(1.90, 3.35, r_cyl_eye);
  let u_in_z = 1.0 - smoothstep(0.28, 0.88, z_eff_eye);
  let in_disc_t = clamp(u_in_r * u_in_z, 0.0, 1.0);
  // C^2 quintic smooth transition into the stellar disc -> zero popping on S6 fly-throughs!
  let in_disc_w = in_disc_t * in_disc_t * in_disc_t * (in_disc_t * (in_disc_t * 6.0 - 15.0) + 10.0);
  return in_disc_w;
}

// #import ./bindings.wgsl

// Display: exposure (auto-exposure, camera gain, Purkinje shift), HDR / asinh / filmic tonemap and sRGB
// encoding, plus the debug colour maps. Future O stage: display (O5 meters it on `calibrated`).

fn colormap_inferno(t_in: f32) -> vec3<f32> {
  let t = clamp(t_in, 0.0, 1.0);
  let c0 = vec3<f32>(0.02, 0.01, 0.08);
  let c1 = vec3<f32>(0.42, 0.08, 0.48);
  let c2 = vec3<f32>(0.88, 0.34, 0.16);
  let c3 = vec3<f32>(0.99, 0.94, 0.48);
  if (t < 0.35) { return mix(c0, c1, t / 0.35); }
  if (t < 0.72) { return mix(c1, c2, (t - 0.35) / 0.37); }
  return mix(c2, c3, (t - 0.72) / 0.28);
}

fn colormap_turbo(t_in: f32) -> vec3<f32> {
  let t = clamp(t_in, 0.0, 1.0);
  return clamp(
    vec3<f32>(
      0.1357 + t * (4.6153 + t * (-42.6603 + t * (132.1311 + t * (-152.9423 + t * 59.2864)))),
      0.0914 + t * (2.1942 + t * (4.8430 + t * (-14.1850 + t * (4.2773 + t * 2.8296)))),
      0.1067 + t * (12.6419 + t * (-60.5820 + t * (110.3628 + t * (-89.9031 + t * 27.3482)))),
    ),
    vec3<f32>(0.0),
    vec3<f32>(1.0),
  );
}

  // HDR Exposure (incorporating GPU log2-luminance histogram auto-exposure & physical aperture/exposure radiometry!)
fn display_exposure(i_total: vec3<f32>, extra_disp_rgb: vec3<f32>) -> vec3<f32> {
  let w_rgb = obs.display_weights.xyz;
  let ae_mult = clamp(auto_exp_ro[0], 0.02, 24.0);
  let cam_gain_mult = max(u_cam_opt.opt1.w, 1e-4);
  let gain = max(obs.display_weights.w, 1e-4) * ae_mult * cam_gain_mult;
  var c_lin = max(i_total * w_rgb * gain + extra_disp_rgb * ae_mult, vec3<f32>(0.0));

  // Optional human-eye scotopic/mesopic Purkinje rod desaturation on faint nebulae/outer arms
  if (u_cam_opt.opt3.y > 0.5) {
    let y_rod = 0.14 * c_lin.x + 0.56 * c_lin.y + 0.30 * c_lin.z;
    let scotopic_w = 1.0 - smoothstep(0.03, 0.45, y_rod);
    c_lin = mix(c_lin, vec3<f32>(0.82, 0.96, 1.14) * y_rod, 0.78 * scotopic_w);
  }
  return c_lin;
}

fn display_tonemap(c_lin: vec3<f32>) -> vec4<f32> {
  let weights = vec3<f32>(0.2126,0.7152,0.0722);
  // Keep the legacy stretch calibration for faint sources. Transition
  // to photometric luminance before highlights need gamut compression.
  let old_i = dot(c_lin,vec3<f32>(0.28,0.44,0.28));
  let intensity = max(mix(old_i,dot(c_lin,weights),smoothstep(0.2,0.7,old_i)),1e-7);
  // Extended-range float16 HDR swapchain path (`rgba16float` canvas with `toneMapping: { mode: 'extended' }`):
  if (u_cam_opt.opt2.w > 0.5) {
    let lum_hdr = intensity;
    let q_hdr = select(5.5, obs.reserved0.w, obs.reserved0.w > 0.5);
    let norm_hdr = log(q_hdr + sqrt(1.0 + q_hdr * q_hdr)) * 0.95;
    // Preserve up to 8x SDR peak white (>1.0 linear) for blazing star cores & galactic nuclei on Apple XDR displays!
    let f_hdr = log(q_hdr * lum_hdr + sqrt(1.0 + q_hdr * q_hdr * lum_hdr * lum_hdr)) / (norm_hdr * lum_hdr);
    let hdr_y = min(8.0,lum_hdr*f_hdr);
    let delta = (c_lin-vec3<f32>(lum_hdr))*f_hdr;
    let high = max(max(delta.x,delta.y),delta.z);
    return vec4<f32>(vec3<f32>(hdr_y)+delta*clamp((8.0-hdr_y)/max(high,1e-7),0.0,1.0),1.0);
  }

  let lum_i = intensity;
  var rgb = vec3<f32>(0.0);
  let tonemap_mode = u32(round(u_cam_opt.opt0.w));

  if (tonemap_mode == 1u) {
    // Chromaticity-preserving Filmic / ACES-fitted HDR curve (preserves calibrated astronomical colour ratios!)
    let x_a = lum_i * 1.35;
    let lum_aces = clamp((x_a * (2.51 * x_a + 0.03)) / (x_a * (2.43 * x_a + 0.59) + 0.14), 0.0, 1.0);
    rgb = c_lin * (lum_aces / lum_i);
  } else {
    // Chromaticity-Preserving Lupton et al. (2004, PASP 116, 133) Asinh HDR Tonemap!
    let q_asinh = select(5.5, obs.reserved0.w, obs.reserved0.w > 0.5);
    let norm_denom = log(q_asinh + sqrt(1.0 + q_asinh * q_asinh)) * 0.95;
    let f_stretch = log(q_asinh * lum_i + sqrt(1.0 + q_asinh * q_asinh * lum_i * lum_i)) / (norm_denom * lum_i);
    rgb = c_lin * f_stretch;
  }

  // A peak-channel shoulder can turn a blue addition into a dark hole in
  // a bright disc. Compress luminance monotonically, then fit chroma to the
  // available gamut along a constant-luminance line towards neutral.
  let y = dot(rgb,weights);
  let peak = max(rgb.x,max(rgb.y,rgb.z));
  let driver = mix(peak,y,smoothstep(0.35,0.75,peak));
  let mapped = y / pow(1.0 + pow(driver,2.4),1.0/2.4);
  let chroma = (rgb-vec3<f32>(y))*(mapped/max(y,1e-7));
  let excess = max(max(chroma.x,chroma.y),chroma.z);
  rgb = vec3<f32>(mapped)+chroma*clamp((1.0-mapped)/max(excess,1e-7),0.0,1.0);

  let srgb = pow(clamp(rgb, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(1.0 / 2.2));
  return vec4<f32>(srgb, 1.0);
}

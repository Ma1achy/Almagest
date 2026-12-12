// #import ./bindings.wgsl

// #import ./aces.wgsl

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
  if (u_cam_opt.opt1.z>0.5) {
    // Ideal photon counter has no ADC. Apply the exposure index only
    // after calibration, never to the photon statistics.
    let N = auto_exp_ro[1];
    let H = auto_exp_ro[0]*auto_exp_ro[3]/(12.5*N*N);
    return max(vec3f(0),i_total*(1.08e-4*.18*H/obs.flux_cfg.x)+extra_disp_rgb);
  }
  let w_rgb = obs.display_weights.xyz;
  let ae_mult = clamp(auto_exp_ro[0], 0.02, 24.0);
  let cam_gain_mult = u_cam_opt.opt1.w;
  let gain = max(obs.display_weights.w, 1e-4) * ae_mult * cam_gain_mult;
  var c_lin = max(i_total * w_rgb * gain + extra_disp_rgb * ae_mult, vec3<f32>(0.0));

  // Protect the sky from a steep faint-end stretch. Estimate RMS per
  // displayed sample in calibrated flux, including native pixel binning.
  // Keep the signed residual until after measuring colour significance.
  if (u_cam_opt.reserved.z>0.5) {
    let pitch = u_cam_opt.sampling.x;
    let variance = u_cam_opt.background.xyz + vec3f(
      u_cam_opt.background.w*u_cam_opt.background.w + u_cam_opt.sampling.z*u_cam_opt.sampling.z/12.);
    let sigma = sqrt(variance/u_cam_opt.sampling.w) /
      (u_cam_opt.conversion.xyz*pitch*max(1.,pitch));
    // A sky-saturated channel has no usable residual (e.g. MIRI F2100W).
    // Its negative pedestal must not erase detections in other filters.
    let usable = (u_cam_opt.background.xyz<u_cam_opt.conversion.www) |
      vec3<bool>(u_cam_opt.conversion.w==0.);
    let sn = select(vec3f(0),i_total/max(sigma,vec3f(1e-12)),usable);
    c_lin = select(vec3f(0),c_lin,usable);
    let significance = dot(sn,vec3f(.57735));
    // Roll off chroma near the noise floor, then lift faint detections.
    let trusted = smoothstep(.45,3.,significance);
    let neutral = vec3f(dot(c_lin,vec3f(.333333)));
    let faint = 1.+3.*exp(-8.*neutral.x);
    c_lin = mix(neutral,c_lin,trusted)*trusted*faint;
  }

  // Optional human-eye scotopic/mesopic Purkinje rod desaturation on faint nebulae/outer arms
  if (u_cam_opt.opt3.y > 0.5) {
    let y_rod = 0.14 * c_lin.x + 0.56 * c_lin.y + 0.30 * c_lin.z;
    let scotopic_w = 1.0 - smoothstep(0.03, 0.45, y_rod);
    c_lin = mix(c_lin, vec3<f32>(0.82, 0.96, 1.14) * y_rod, 0.78 * scotopic_w);
  }
  return c_lin;
}

// CSS Color 4 sample matrices, inverse Display P3 NPM times Rec.709 NPM.
// Both have D65 white. Survey band assignments remain false colour.
fn display_primaries(rgb: vec3f, p3: bool) -> vec3f {
  if (!p3) { return rgb; }
  return mat3x3f(0.82246197,0.0331942,0.01708263,
    0.17753803,0.9668058,0.07239744,0,0,0.91051993)*rgb;
}

// Keep the preset Q and gain until S6. Fit only chroma at constant Y
// so adding a blue source cannot darken a bright disc. Hard clipping at
// reference white is the SDR endpoint, with no second tone curve.
fn survey_output(c_lin: vec3f, q: f32, p3: bool) -> vec3f {
  let y = dot(c_lin,vec3f(0.212639006,0.715168679,0.072192315));
  if (y<=0.0) { return vec3f(0); }
  var mapped = y;
  if (q>0.0) { mapped = asinh(q*y)/asinh(q); }
  if (mapped>=1.0) { return vec3f(1); }
  let delta = (display_primaries(c_lin,p3)-vec3f(y))*(mapped/y);
  let excess = max(delta.r,max(delta.g,delta.b));
  var chroma = 1.0;
  if (excess>1.0-mapped) { chroma = (1.0-mapped)/excess; }
  return srgb_encode(saturate(vec3f(mapped)+delta*chroma));
}

// The input is already integrated over the render pixel.
fn legacy_rgb_output(flux: vec3f, weights: vec3f) -> vec4f {
  let planes = max(vec3<f32>(0), flux * weights + 0.03);
  let intensity = max(dot(planes, vec3<f32>(1.0/3.0)), 1e-8);
  let factor = asinh(20.0 * intensity) / sqrt(20.0);
  return vec4<f32>(clamp(planes * factor / intensity, vec3<f32>(0), vec3<f32>(1)),1);
}

fn display_tonemap(c_lin: vec3f) -> vec4f {
  let p3 = u_cam_opt.p3>0.5;
  if (u_cam_opt.opt0.w>0.5) {
    if (u_cam_opt.opt2.w>0.5) {
      return vec4f(hdr_output(c_lin,p3,u_cam_opt.opt2.w>1.5),1);
    }
    return vec4f(aces_output(c_lin,p3),1);
  }
  return vec4f(survey_output(c_lin,obs.reserved0.w,p3),1);
}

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
fn display_exposure(i_total: vec3<f32>, extra_disp_rgb: vec3<f32>, expected: vec3f) -> vec3<f32> {
  if (u_cam_opt.exposure.w>0.5) {
    // Ideal photon counter has no ADC. Apply the exposure index only
    // after calibration, never to the photon statistics.
    let N = auto_exp_ro[1];
    let H = auto_exp_ro[0]*auto_exp_ro[3]/(12.5*N*N);
    // Map the camera meter reading to the fitted disc key. This fixed
    // scale preserves exposure changes without metering the display again.
    let key = select(0.18,0.012,u_cam_opt.opt0.w>1.5);
    var signal = i_total;
    if (u_cam_opt.exposure.w > 1.5 && u_cam_opt.opt0.w == 2.) {
      // Smooth black point in units of combined sky shot noise. Keep
      // signed calibrated data, source colours and bright knots intact.
      let pupil = u_cam_opt.exposure.x/N;
      let dose = pupil*pupil*auto_exp_ro[0]/u_cam_opt.exposure.y;
      let rms = sqrt(u_cam_opt.background.xyz/max(1e-12,dose*u_cam_opt.sampling.w))
                / max(vec3f(1e-12),u_cam_opt.conversion.xyz);
      // Estimate significance on a fixed multiple of the diffraction
      // scale. With a fixed pupil resizing
      // cannot switch a real source on or off. Use the expected signal
      // for this weight to avoid rectifying random positive excursions.
      let sn = dot(expected,vec3f(1))/max(length(rms),1e-12)
              * (u_cam_opt.opt0.y/sqrt(obs.flux_cfg.x));
      // Gradual toe, with no threshold crossing at a pixel boundary.
      let knee2 = 20.*20.;
      let trust = sn*sn/(sn*sn+knee2);
      // The old double weighting erased sky shot noise at zero signal.
      // Set the preview black point in sky sigma (mean of the round-four
      // XDF masked offsets / blurred RMS). Use one achromatic display
      // gain fitted to the red RMS, leaving the detector colours intact.
      // Surface-brightness noise scales inversely with pixel width.
      let skyGain = .38*min(1.,sqrt(obs.flux_cfg.x)/.19);
      let residual = i_total-expected;
      let sky = skyGain*(residual-.28*rms);
      signal = expected*trust + mix(sky,residual,trust*trust);
      if (obs.reserved0.x > .5) {
        // In Navigate, Auto can meter almost empty sky at maximum ISO.
        // Diffraction-aperture significance above is not the S/N of a
        // detector pixel. Estimate that separately from sky + source
        // Poisson variance. Use the expected counts so positive noise
        // excursions cannot select themselves into the preview.
        let variance = rms*rms + expected /
          max(vec3f(1e-12),u_cam_opt.conversion.xyz*dose*u_cam_opt.sampling.w);
        let total = dot(expected,vec3f(1));
        let sn2 = total*total / max(1e-24,dot(variance,vec3f(1)));
        // Pool the three bands for faint detections. Restore independent
        // colour residuals only at higher significance. Calibrated taps
        // retain the independent native detector samples.
        let grey = vec3f(dot(residual,vec3f(1./3.)));
        let grain = mix(grey,residual,sn2/(sn2+400.));
        signal = expected*trust + trust*trust*grain*(sn2/(sn2+25.));
      }
    }
    // Exposure sets the luminance scale. The ACS display still needs
    // the same filter white balance as the fixed-exposure path.
    if (u_cam_opt.opt0.w>1.5) {
      signal *= obs.display_weights.xyz;
      // The fitted external disc key assumes a large surround of empty
      // sky. For immersed wide fields lift the midtones by one stop.
      let eye = vec3f(obs.inv_cam_r0.w,obs.inv_cam_r1.w,obs.inv_cam_r2.w);
      let local = 1.0 - smoothstep(3.5,6.0,length(eye));
      if (obs.reserved0.x > .5 && u_cam_opt.exposure.w > 1.5) {
        signal *= 1.0 + local;
      }
    }
    return max(vec3f(0),signal*(1.08e-4*key*H/obs.flux_cfg.x)+extra_disp_rgb);
  }
  let w_rgb = obs.display_weights.xyz;
  let ae_mult = clamp(auto_exp_ro[0], 0.02, 24.0);
  let cam_gain_mult = u_cam_opt.opt1.w;
  let gain = max(obs.display_weights.w, 1e-4) * ae_mult * cam_gain_mult;
  var c_lin = max(i_total * w_rgb * gain + extra_disp_rgb * ae_mult, vec3<f32>(0.0));

  // Protect the sky from a steep faint-end stretch. Estimate RMS per
  // displayed sample in calibrated flux, including native pixel binning.
  // Keep the signed residual until after measuring colour significance.
  if (u_cam_opt.exposure.z>0.5) {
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

fn display_tonemap(c_lin: vec3f, p: vec2f) -> vec4f {
  let p3 = u_cam_opt.p3>0.5;
  if (u_cam_opt.opt0.w>1.5) {
    let y = dot(c_lin,vec3f(0.212639,0.715169,0.072192));
    return vec4f(space_camera_output(c_lin*highlight_scale(p,y),u_cam_opt.opt0.w>2.5,p3),1);
  }
  if (u_cam_opt.opt0.w>0.5) {
    if (u_cam_opt.opt2.w>0.5) {
      return vec4f(hdr_output(c_lin,p3,u_cam_opt.opt2.w>1.5),1);
    }
    return vec4f(aces_output(c_lin,p3),1);
  }
  return vec4f(survey_output(c_lin,obs.reserved0.w,p3),1);
}

// Estimate the local pedestal in the optical image, independent of
// read noise. Limit each neighbour to the centre to reject hot pixels.
// Only highlights above their surroundings get extra compression.
fn highlight_scale(p: vec2f, y: f32) -> f32 {
  if (y<=0.055 || u_cam_opt.opt1.x<0.5) { return 1.0; }
  let w = obs.display_weights.xyz*vec3f(0.212639,0.715169,0.072192);
  let centre = max(dot(w,optical_at(p)),1e-10);
  let radius = max(2.0,round(min(obs.screen_cfg.x,obs.screen_cfg.y)*0.012));
  var sum = 0.0;
  for (var i=0; i<8; i++) {
    let d = vec2f(cos(f32(i)*0.78539816),sin(f32(i)*0.78539816));
    sum += saturate(dot(w,optical_at(p+round(radius*d)))/centre);
  }
  // Above the local knee, output grows as input^0.32. A crossfade
  // between two slopes can instead reverse contrast at the transition.
  return pow(min(1.0,0.055/y+sum/8.0),0.68);
}

// Approximate the CIE 1931 2° observer from the balanced ACS bands.
// Integrate piecewise linear bases at 434/581/797 nm under D65, then
// XYZ to Rec.709, normalising each row for neutral white. Retain part
// of the original palette for the narrowband line and arm colour.
fn space_camera_output(rgb: vec3f, cinematic: bool, p3: bool) -> vec3f {
  let observer = mat3x3f(0.18949,-0.00854,-0.00276,
    0.95226,0.76082,0.06686, -0.14175,0.24772,0.93590);
  let colour = mix(rgb,observer*rgb,0.42);
  let y = dot(colour,vec3f(0.212639,0.715169,0.072192));
  if (y<=0.0) { return vec3f(0); }

  // Fit in linear light to M51 and NGC 6744 regional display medians.
  // The second power steepens the arm-to-core transition before the
  // shoulder. Reserve output headroom even for unresolved sources.
  let fit = select(vec3f(0.460,0.726,0.947),vec3f(0.914,0.622,1.258),cinematic);
  let z = pow(y/fit.x,fit.y)*pow(1.0+y/0.16,fit.z);
  let mapped = 0.963*z/(1.0+z)*(y/(y+0.000095));
  let delta = (display_primaries(colour,p3)/y-1.0)*mapped;
  let high = max(1e-7,max(delta.r,max(delta.g,delta.b)));
  let low = max(1e-7,-min(delta.r,min(delta.g,delta.b)));
  let chroma = min(mix(1.32,0.82,smoothstep(0.025,0.30,y)),min((0.984-mapped)/high,0.98*mapped/low));
  return srgb_encode(vec3f(mapped)+chroma*delta);
}

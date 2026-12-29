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

// Black point at the sky background, on luminance so colour is kept.
// `black` is in the units of `c`. The toe is a hyperbola one fifth of the
// black level wide: no threshold, and noise at the sky level survives.
// Below half the black level the gain holds. Dividing by a luminance near
// zero would turn opposite noise in two bands into one bright pixel.
fn black_point(c: vec3f, black: f32) -> vec3f {
  if (black <= 0.0) { return c; }
  let y = dot(c,vec3f(0.212639,0.715169,0.072192));
  let d = y-black;
  let e = .2*black;
  return c*(.5*(d+sqrt(d*d+e*e))/max(y,.5*black));
}

// RMS of a blank calibrated render pixel, in nMgy. Sky and dark are
// Poisson even after their means have been subtracted. Read and ADC
// variance recur on every sub. Spatial binning averages 1/pitch² wells.
fn sky_rms(black: f32) -> vec3f {
  let dose = exposure_dose();
  let reads = f32(exposure_count());
  let conv = max(vec3f(1e-30),dose*u_cam_opt.conversion.xyz*u_cam_opt.sampling.y);
  let adc = select(vec3f(0),u_cam_opt.band_gain.xyz*u_cam_opt.band_gain.xyz/12.,u_cam_opt.band_well.xyz>vec3f(0));
  let variance = exposure_background(dose) + black*conv +
    u_cam_opt.band_read.xyz*u_cam_opt.band_read.xyz + adc;
  let pitch = u_cam_opt.sampling.x;
  // Mean squared overlap of a square drop in one dimension. The two
  // axes multiply in variance, giving one factor in the standard deviation.
  let overlap = select(1.-min(pitch,1./pitch)/3.,1.,pitch<.25 || u_cam_opt.opt1.x>.5 || u_cam_opt.opt3.y>.5);
  return sqrt(variance/max(reads,1.))*min(1.,pitch)*overlap/conv;
}

// Display levels from the meter in calibrated surface brightness per
// render pixel: x = black, y = white minus black (0 when unmetered).
fn display_levels() -> vec2f {
  let black = auto_exp_ro[5]*obs.flux_cfg.x;
  let white = auto_exp_ro[6]*obs.flux_cfg.x;
  return select(vec2f(0),vec2f(black,white-black),white>black);
}

  // HDR Exposure (incorporating GPU log2-luminance histogram auto-exposure & physical aperture/exposure radiometry!)
// Scene value of the frame's metered white: 0.9 on the ACES tone scale.
const IDEAL_VIEW_WHITE: f32 = 1.6;
fn display_exposure(i_total: vec3<f32>, extra_disp_rgb: vec3<f32>, expected: vec3f) -> vec3<f32> {
  if (u_cam_opt.channel_exposure.w > 0.5) {
    // Ideal view at any wavelength: the noiseless image, each channel at its
    // own exposure, between the frame's metered black and white.
    let levels = display_levels();
    let rgb = black_point(expected*u_cam_opt.channel_exposure.xyz,levels.x);
    return select(vec3f(0),max(vec3f(0),rgb)*(IDEAL_VIEW_WHITE/max(levels.y,1e-30)),levels.y>0.) + extra_disp_rgb;
  }
  if (u_cam_opt.exposure.w>2.5) {
    // The tap is calibrated per filter. A common electrons/nMgy
    // factor preserves the eye's mesopic threshold and fallback scale.
    let mean_conv = exposure_dose()*u_cam_opt.sampling.y*dot(u_cam_opt.conversion.xyz,vec3f(1./3.));
    var signal = i_total*mean_conv;
    let neutral = vec3f(dot(signal,vec3f(.21,.72,.07)));
    if (u_cam_opt.opt3.y>.5) { signal = mix(neutral,signal,smoothstep(0.,200.,neutral.x)); }
    // White balance without changing luminance, so the levels metered
    // in calibrated flux apply to the balanced image.
    let w = obs.display_weights.xyz/max(1e-30,dot(obs.display_weights.xyz,vec3f(0.212639,0.715169,0.072192)));
    let levels = display_levels();
    if (levels.y > 0.0) {
      // Survey convention (Lupton et al. 2004): subtract the sky, scale
      // calibrated flux to the frame's white level, then asinh in
      // survey_output. Auto also limits the faint end below.
      let rgb = black_point(signal,levels.x*mean_conv)*w/mean_conv;
      if (u_cam_opt.exposure.z>0.) {
        // Limit the asinh slope on empty fields. Pool faint colours using
        // measured luminance, keeping the signed samples until this step.
        let luma = vec3f(.212639,.715169,.072192);
        let sigma = max(1e-20,length(sky_rms(levels.x)*w*luma));
        let y = max(0.,dot(rgb,luma));
        let colour = mix(vec3f(y),rgb,smoothstep(0.,12.*sigma,y));
        let toe = y/(y+5.*sigma);
        return max(vec3f(0),colour)*toe/max(levels.y,300.*sigma) + extra_disp_rgb;
      }
      return max(vec3f(0),rgb)/levels.y + extra_disp_rgb;
    }
    let rgb = max(vec3f(0),signal)*obs.display_weights.xyz;
    let well = select(65535.,u_cam_opt.conversion.w,u_cam_opt.conversion.w>0.);
    let range = min(well,65535.*u_cam_opt.sampling.z);
    let linear = rgb/max(1.,sqrt(range));
    let peak = max(linear.x,max(linear.y,linear.z));
    return linear * (.72/(1.+peak)) + extra_disp_rgb;
  }
  if (u_cam_opt.exposure.w>0.5) {
    // Ideal photon counter has no ADC. Apply the exposure index only
    // after calibration, never to the photon statistics.
    let N = auto_exp_ro[1];
    // A tracked cinema sequence integrates the aligned frames. Each
    // frame retains its own shutter, ADC, read noise and clipping limit.
    let frames = select(1.,auto_exp_ro[4],u_cam_opt.opt1.x<.5);
    let H = frames*auto_exp_ro[0]*auto_exp_ro[3]/(12.5*N*N);
    // Map the camera meter reading to its key. The meter is a log mean,
    // and space is a low-key scene: Reinhard et al. (2002) put the log
    // average of low-key scenes at 0.09. The cinematic look keeps its
    // fitted disc key. A fixed scale preserves exposure changes without
    // metering the display again.
    let key = select(0.09,0.012,u_cam_opt.opt0.w>2.5);
    var signal = i_total;
    if (u_cam_opt.opt1.x<.5 && u_cam_opt.exposure.z>=0. && frames>1.) {
      // The cinema sensor reads once per short frame. Evaluate the
      // variance of the aligned mean, including quantisation and native
      // pixel binning. Apply the same faint-colour pooling as Ideal.
      let dose=exposure_dose();
      let conv=dose*u_cam_opt.conversion.xyz*u_cam_opt.sampling.y;
      let charge=expected*conv;
      let readRms=u_cam_opt.band_read.xyz;
      let bin=min(1.,u_cam_opt.sampling.x);
      let variance=(charge+exposure_background(dose)+readRms*readRms+
        u_cam_opt.band_gain.xyz*u_cam_opt.band_gain.xyz/12.)*bin*bin/frames;
      let total=dot(charge,vec3f(1));
      let sn2=total*total/max(1e-18,dot(variance,vec3f(1)));
      let residual=i_total-expected;
      let neutral=vec3f(dot(residual,vec3f(1./3.)));
      let grain=mix(neutral,residual,sn2/(sn2+400.));
      signal=(expected+grain*sn2/(sn2+400.))*sn2/(sn2+9.);
    }
    if (u_cam_opt.exposure.w > 1.5 && u_cam_opt.opt0.w == 2.) {
      // Smooth black point in units of combined sky shot noise. Keep
      // signed calibrated data, source colours and bright knots intact.
      let dose = exposure_dose();
      let electrons = max(vec3f(1e-12),u_cam_opt.conversion.xyz);
      let gathered = max(1e-12,dose*auto_exp_ro[4]);
      let rms = sqrt(u_cam_opt.background.xyz/gathered)/electrons;
      let pixel = sqrt(obs.flux_cfg.x);
      // Estimate significance on a fixed multiple of the diffraction
      // scale. With a fixed pupil resizing
      // cannot switch a real source on or off. Use the expected signal
      // for this weight to avoid rectifying random positive excursions.
      // Detections are made on the combined image. Using the noise
      // of just one read here erased real diffuse light in deep stacks.
      // At wide angles a diffraction element can be smaller than a
      // pixel. The smallest independent detection is still one pixel.
      let aperture = max(1.,u_cam_opt.opt0.y/pixel);
      let sn = aperture*dot(expected,vec3f(1))/max(length(rms),1e-12);
      // Gradual toe, with no threshold crossing at a pixel boundary.
      let knee2 = 20.*20.;
      let trust = sn*sn/(sn*sn+knee2);
      // The old double weighting erased sky shot noise at zero signal.
      // Set the preview black point in sky sigma (mean of the round-four
      // XDF masked offsets / blurred RMS). Use one achromatic display
      // gain fitted to the red RMS, leaving the detector colours intact.
      // Surface-brightness noise scales inversely with pixel width.
      let skyGain = .38*min(1.,pixel/.19);
      let residual = i_total-expected;
      let sky = skyGain*(residual-.28*rms);
      signal = expected*trust + mix(sky,residual,trust*trust);
      // Retain the XDF sky calibration on fine survey grids.
      let wide = smoothstep(.3,3.,pixel);
      if (wide > 0.) {
        // In Navigate, Auto can meter almost empty sky at maximum ISO.
        // Diffraction-aperture significance above is not the S/N of a
        // detector pixel. Estimate that separately from sky + source
        // Poisson variance. Use the expected counts so positive noise
        // excursions cannot select themselves into the preview.
        let variance = rms*rms + expected/(electrons*gathered);
        let total = dot(expected,vec3f(1));
        let sn2 = total*total / max(1e-24,dot(variance,vec3f(1)));
        // Pool the three bands for faint detections. Restore independent
        // colour residuals only at higher significance. Calibrated taps
        // retain the independent native detector samples.
        let grey = vec3f(dot(residual,vec3f(1./3.)));
        let grain = mix(grey,residual,sn2/(sn2+400.));
        // At coarse sampling unresolved galaxies merge to a pedestal.
        // Set black at the low sky quantile outside the disc. Inside,
        // diffuse starlight fills the frame and is part of the subject.
        let disc = observer_in_disc_weight(camera_eye_world_3d(obs));
        let skySub = (1.-disc)*display_levels().x;
        let diffuse = max(expected-skySub,vec3f(0))*trust;
        signal = mix(signal, diffuse + trust*trust*grain*(sn2/(sn2+25.)),wide);
        // Compress the range of resolved starlight before the ACES toe.
        // Use the expected diffuse light for the gain, so positive noise
        // excursions cannot open the shadows. Leave the sky residual alone.
        if (disc > 0.) {
          let y = dot(diffuse*obs.display_weights.xyz,vec3f(.2126,.7152,.0722))
                  * (1.08e-4*key*H/obs.flux_cfg.x);
          // One third stop of fill, rolling into a square-root response
          // below the low key. Bound the slope at the foot of the curve.
          let toe = .06/max(.001,y);
          let gain = 1.26*sqrt(sqrt(sqrt(1.+toe*toe*toe*toe)));
          signal += wide*disc*diffuse*(gain-1.);
        }
      }
    }
    // Exposure sets the luminance scale. The ACS display still needs
    // the same filter white balance as the fixed-exposure path.
    if (u_cam_opt.opt0.w>0.5) {
      signal *= obs.display_weights.xyz;
    }
    // Camera tone curves carry their own shoulder; the survey stretch is
    // asinh. Neither wants a second compression here.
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
    let variance = u_cam_opt.background.xyz +
      u_cam_opt.band_read.xyz*u_cam_opt.band_read.xyz + u_cam_opt.band_gain.xyz*u_cam_opt.band_gain.xyz/12.;
    let sigma = sqrt(variance/u_cam_opt.sampling.w) /
      (u_cam_opt.conversion.xyz*pitch*max(1.,pitch));
    // A sky-saturated channel has no usable residual (e.g. MIRI F2100W).
    // Its negative pedestal must not erase detections in other filters.
    let usable = (u_cam_opt.background.xyz<u_cam_opt.band_well.xyz) |
      (u_cam_opt.band_well.xyz==vec3f(0));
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
  var mapped = y;
  if (q>0.0) { mapped = asinh(q*y)/asinh(q); }
  // Reserve headroom for colour in a stretched survey. Leave the
  // published replay transfer function unchanged.
  return tone_output(c_lin,y,mapped,select(1.,.98,u_cam_opt.exposure.w>.5),p3);
}

// Map luminance through a tone curve and carry the scene's colour ratios
// unchanged: chroma scales with the tone, and is reduced only by what a
// pixel needs to stay inside the display gamut at constant luminance.
// So reddening keeps its full chroma until a highlight nears white, and
// colour never depends on exposure.
fn tone_output(c_lin: vec3f, y: f32, mapped: f32, white: f32, p3: bool) -> vec3f {
  if (y<=0.0) { return vec3f(0); }
  if (mapped>=1.0) { return vec3f(1); }
  let delta = (display_primaries(c_lin,p3)-vec3f(y))*(mapped/y);
  let high = max(delta.r,max(delta.g,delta.b));
  let low = -min(delta.r,min(delta.g,delta.b));
  var chroma = 1.0;
  // Past white there is no colour left. A grey pixel there has high 0, and 0 / 0 drew it black.
  if (high>white-mapped) { chroma = max(white-mapped,0.0)/max(high,1e-30); }
  if (low>mapped) { chroma = min(chroma,mapped/low); }
  return srgb_encode(saturate(vec3f(mapped)+delta*chroma));
}

// The ACES 2 tone scale (SDR, 100 nit) on luminance, as aces_output
// evaluates it for a neutral input.
fn aces_tonescale(y: f32) -> f32 {
  let v = 0.793700572*max(y,0.0);
  let f = 1.04710376*pow(v/(v+0.730092137),1.15);
  return min(1.0,f*f/(f+0.04));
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
  if (u_cam_opt.opt0.w>2.5) {
    let y = dot(c_lin,vec3f(0.212639,0.715169,0.072192));
    return vec4f(space_camera_output(c_lin*highlight_scale(p,y),true,p3),1);
  }
  // The Ideal camera renders like a camera: the ACES 2 tone scale, whose
  // toe and mid-tone contrast put empty sky near black and whose shoulder
  // holds stars and the bulge.
  if (u_cam_opt.opt0.w>0.5) {
    if (u_cam_opt.opt2.w>0.5) {
      return vec4f(hdr_output(c_lin,p3,u_cam_opt.opt2.w>1.5),1);
    }
    // ACES 2's tone scale on luminance with the scene's colour ratios.
    // Its JMh path to white desaturated the reddened disc (ln R/B gain
    // 0.72 in the brightest third at i60); this keeps it near 1.
    let y = dot(c_lin,vec3f(0.212639006,0.715168679,0.072192315));
    return vec4f(tone_output(c_lin,y,aces_tonescale(y),.98,p3),1);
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

// The cinematic look differs from the Ideal camera only in its tone
// curve. Colour is the same scene ratios: a 0.42 mix toward an ACS-band
// CIE observer matrix cut the ln(R/B) gain of the reddened disc to
// 0.75-0.83 (chroma.py, i60/i20z4/sun/arm), and the Ideal camera, which
// keeps 0.95-0.99, never applied it.
fn space_camera_output(rgb: vec3f, cinematic: bool, p3: bool) -> vec3f {
  let colour = rgb;
  let y = dot(colour,vec3f(0.212639,0.715169,0.072192));
  if (y<=0.0) { return vec3f(0); }

  // Fit in linear light to M51 and NGC 6744 regional display medians.
  // The second power steepens the arm-to-core transition before the
  // shoulder. Reserve output headroom even for unresolved sources.
  let fit = select(vec3f(0.460,0.726,0.947),vec3f(0.914,0.622,1.258),cinematic);
  let z = pow(y/fit.x,fit.y)*pow(1.0+y/0.16,fit.z);
  let mapped = 0.963*z/(1.0+z)*(y/(y+0.000095));
  // Colour as every camera family carries it: the scene ratios, cut only
  // by the constant-luminance gamut fit. A fixed 0.82 chroma above y=0.3
  // and a headroom cap halved the ln(R/B) gain of the reddened disc from
  // outside (0.46 at i60, 0.32 at i20z4, against 0.9 inside).
  return tone_output(colour,y,mapped,0.984,p3);
}

// #import ./splat-types.wgsl

// GPU Reduced-Resolution Log2-Luminance Histogram & Smooth Eye-Adaptation Auto-Exposure
//   - clear_lum_histogram: 1 workgroup (64 threads) clears the 64-bin histogram (<0.005 ms)
//   - build_lum_histogram: 16x16 workgroups sample 4x4-strided HDR linear radiance with
//     whole-frame, centre-weighted, or spot-on-galaxy metering (<0.04 ms at 1920x1080)
//   - adapt_auto_exposure: 1 workgroup (64 threads) computes percentile-clipped [P_low, P_high]
//     log-mean luminance and updates persistent GPU exposure state with asymmetric temporal
//     eye-adaptation (<0.01 ms, zero CPU readback stall!)


struct AutoExposureUniform {
  // Physical programs use cfg0.zw for lens limits, cfg2.w for minimum time,
  // cfg1.zw as maximum shutter time and exposure index,
  // cfg2.xyz as base f-number, shutter seconds and sky surface brightness.
  // x = enabled (0/1), y = metering_mode (0=whole, 1=centre, 2=spot_galaxy), z = low_pct, w = high_pct
  cfg0: vec4<f32>,
  // x = dt_sec, y = tau_brighten_sec, z = tau_darken_sec, w = target_key_lum
  cfg1: vec4<f32>,
  // x = min_mult, y = max_mult, z = manual_mult, w = base_display_gain
  cfg2: vec4<f32>,
  // x = spot_cx_px, y = spot_cy_px, z = spot_radius_px, w = reset_snap (1 = immediate)
  cfg3: vec4<f32>,
  response: vec4f, // xyz native well fractions per nMgy/s, w frame time the flight software skips
  sky: vec4f,      // xyz background well fractions/s, w stack limit
  timing: vec4f,   // frame interval, read overhead, preferred duration, reads
  // Survey programs: a menu of up to eight frame times (zero = unused).
  // Photographic programs: times.xy is the lens body's exposure index range.
  times: array<vec4f, 2>,

}

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> u_ae: AutoExposureUniform;
@group(0) @binding(2) var<storage, read> optical_flux: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> hist_bins: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> auto_exp_state: array<f32>;

var<workgroup> sh_bins: array<atomic<u32>, 64>;
var<workgroup> sh_counts: array<u32, 64>;

@compute @workgroup_size(64)
fn clear_lum_histogram(@builtin(local_invocation_index) tid: u32) {
  if (tid < AUTO_EXPOSURE_HIST_BINS) {
    atomicStore(&hist_bins[tid], 0u);
  }
}

@compute @workgroup_size(16, 16)
fn build_lum_histogram(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_index) tid: u32,
) {
  if (tid < AUTO_EXPOSURE_HIST_BINS) {
    atomicStore(&sh_bins[tid], 0u);
  }
  workgroupBarrier();

  if (u_ae.cfg0.x > 0.5) {
    let w_u = max(u32(obs.screen_cfg.x), 1u);
    let h_u = max(u32(obs.screen_cfg.y), 1u);
    let px = gid.x * 4u + 1u;
    let py = gid.y * 4u + 1u;

    if (px < w_u && py < h_u) {
      let em = max(optical_flux[py * w_u + px].xyz, vec3<f32>(0.0));
      let c_w = em * obs.display_weights.xyz;
      var lum = dot(c_w, vec3f(0.212639006, 0.715168679, 0.072192315));

      // Bin surface brightness, independent of render tier and display gain.
      let physical = u_ae.cfg0.x > 1.5;
      if (physical) {
        lum = dot(em,vec3f(.2126,.7152,.0722))/obs.flux_cfg.x + u_ae.cfg2.z;
      }
      if (u_ae.cfg0.x >= 7.) {
        // Meter the first channel to fill, including its sky pedestal.
        let rates = em*u_ae.response.xyz + u_ae.sky.xyz;
        lum = max(rates.x,max(rates.y,rates.z));
      }
      let p_f = vec2<f32>(f32(px), f32(py));
      let scr = vec2<f32>(f32(w_u), f32(h_u));
      let mode = u32(round(u_ae.cfg0.y));
      var meter_w = 4u;

      if (mode == 1u) {
        // Centre-weighted Gaussian metering
        let uv_c = (p_f - 0.5 * scr) / max(0.5 * min(scr.x, scr.y), 1.0);
        let g = exp(-0.85 * dot(uv_c, uv_c));
        meter_w = u32(clamp(round(1.0 + 11.0 * g), 1.0, 12.0));
      } else if (mode == 2u) {
        // Spot metering centred on the projected target galaxy core
        let d_spot = (p_f - u_ae.cfg3.xy) / max(u_ae.cfg3.z, 24.0);
        let r2_s = dot(d_spot, d_spot);
        meter_w = select(0u, u32(clamp(round(12.0 * exp(-0.9 * r2_s)), 1.0, 12.0)), r2_s < 2.25);
      }

      if (physical && mode == 2u) {
        meter_w = select(0u,4u,distance(p_f,u_ae.cfg3.xy)<u_ae.cfg3.z);
      }
      if (meter_w > 0u) {
        var bin_idx = 0u;
        if (lum > exp2(AUTO_EXPOSURE_MIN_LOG2)) {
          let t = clamp((log2(lum) - AUTO_EXPOSURE_MIN_LOG2) / (AUTO_EXPOSURE_MAX_LOG2 - AUTO_EXPOSURE_MIN_LOG2), 0.0, 0.9999);
          bin_idx = 1u + u32(floor(t * f32(AUTO_EXPOSURE_HIST_BINS - 1u)));
        }
        atomicAdd(&sh_bins[bin_idx], meter_w);
      }
    }
  }
  workgroupBarrier();

  if (tid < AUTO_EXPOSURE_HIST_BINS) {
    let local_c = atomicLoad(&sh_bins[tid]);
    if (local_c > 0u) {
      atomicAdd(&hist_bins[tid], local_c);
    }
  }
}

@compute @workgroup_size(64)
fn adapt_auto_exposure(@builtin(local_invocation_index) tid: u32) {
  if (tid < AUTO_EXPOSURE_HIST_BINS) {
    sh_counts[tid] = atomicLoad(&hist_bins[tid]);
  }
  workgroupBarrier();

  if (tid != 0u) {
    return;
  }

  let manual_mult = max(u_ae.cfg2.z, 1e-3);
  if (u_ae.cfg0.x < 0.5) {
    auto_exp_state[0] = manual_mult;
    auto_exp_state[1] = manual_mult;
    auto_exp_state[3] = 1.0;
    return;
  }

  var active_w: u32 = 0u;
  for (var b: u32 = 1u; b < AUTO_EXPOSURE_HIST_BINS; b = b + 1u) {
    active_w = active_w + sh_counts[b];
  }

  // ISO 2720 reflected light equation, K=12.5. ISO 2721 concerns
  // automatic camera controls. This virtual program line is our own.
  // State for physical modes = shutter seconds, f-number, cd/m², ISO.
  let program = u_ae.cfg0.x;
  if (program >= 7.) {
    var t = u_ae.cfg2.y;
    var n = u_ae.cfg2.x;
    var count = u_ae.timing.w;
    if (program == 7.) {
      // The upper bin edge bounds the 99.8th percentile. Exclude rare
      // point sources while leaving headroom for unsampled structure.
      var cumulative = 0u;
      var peak = exp2(AUTO_EXPOSURE_MIN_LOG2);
      for (var i=1u; i<64u; i++) {
        cumulative += sh_counts[i];
        if (f32(cumulative)>=.998*f32(active_w)) {
          peak = exp2(mix(AUTO_EXPOSURE_MIN_LOG2,AUTO_EXPOSURE_MAX_LOG2,f32(i)/63.));
          break;
        }
      }
      let safe = .55/peak;
      let longest = u_ae.cfg1.z;
      let shortest = u_ae.cfg2.w;
      var dose = min(safe,clamp(u_ae.timing.z,shortest,longest));
      let minDose = shortest*pow(n/u_ae.cfg0.w,2.);
      dose = max(dose,minDose);
      if (u_ae.cfg3.w==0. && auto_exp_state[2]>0.) {
        let tau = u_ae.cfg1.y * select(1.,1.15/.65,dose>auto_exp_state[2]);
        dose = exp2(mix(log2(auto_exp_state[2]),log2(dose),1.-exp(-u_ae.cfg1.x/tau)));
      }
      let frame = u_ae.timing.x;
      t = max(shortest,floor(min(dose,longest)/frame)*frame);
      if (u_ae.response.w>0. && abs(t-u_ae.response.w)<.01) { t=max(shortest,t-frame); }
      if (u_ae.times[0].x>0.) {
        t=u_ae.times[0].x;
        for (var i=1u; i<8u; i++) {
          let menu=u_ae.times[i/4u][i%4u];
          if (menu>0. && menu<=dose) { t=menu; }
        }
      }
      n = clamp(n*sqrt(t/dose),n,u_ae.cfg0.w);
      // Preserve the observing budget when shortening subs for bright
      // cores. Include the cost of reading out each integration.
      let budget = max(4.,count)*(min(longest,u_ae.cfg2.y)+u_ae.timing.y);
      count = clamp(round(budget/(t+u_ae.timing.y)),1.,u_ae.sky.w);
      auto_exp_state[2] = dose;
    } else {
      auto_exp_state[2] = t;
    }
    auto_exp_state[0] = t;
    auto_exp_state[1] = n;
    auto_exp_state[3] = count;
    auto_exp_state[4] = count;
    return;
  }
  if (program > 1.5) {
    var sum = 0.0;
    var logs = 0.0;
    var cumulative = 0u;
    var highlight = 0.0;
    for (var i=1u; i<AUTO_EXPOSURE_HIST_BINS; i++) {
      let ev = mix(AUTO_EXPOSURE_MIN_LOG2,AUTO_EXPOSURE_MAX_LOG2,(f32(i)-.5)/63.0);
      sum += exp2(ev)*f32(sh_counts[i]);
      logs += ev*f32(sh_counts[i]);
      if (f32(cumulative)<.995*f32(active_w)) { highlight=exp2(ev); }
      cumulative += sh_counts[i];
    }
    let weight = max(1.,f32(active_w));
    // Evaluative approximation protects the brightest half percent.
    let average = select(sum/weight,max(exp2(logs/weight),highlight/32.),u_ae.cfg0.y==0.);
    // V-band approximation, 1 nMgy/arcsec² = 22.5 AB mag/arcsec².
    var L = max(1e-10,average*1.08e-4);
    if (u_ae.cfg3.w==0. && auto_exp_state[2]>0.) {
      L = exp2(mix(log2(auto_exp_state[2]),log2(L),1.-exp(-u_ae.cfg1.x/u_ae.cfg1.y)));
    }
    let base = u_ae.cfg2.x;
    var N = base;
    var t = u_ae.cfg2.y;
    var iso = u_ae.cfg1.w;
    if (program < 6.) {
      if (program == 2.) { iso=100.; }
      let rate = L*iso/12.5;
      // On a tracking mount, favour photons before increasing gain.
      // Keep diffraction below a pixel tenth by opening the virtual pupil.
      if (program != 4.) {
        let preferred = select(select(300.,120.,program==3.),t,program==5.);
        N = clamp(sqrt(rate*preferred),u_ae.cfg0.z,u_ae.cfg0.w);
      }
      if (program != 5.) { t = clamp(N*N/rate,u_ae.cfg2.w,u_ae.cfg1.z); }
      if (program == 2.) { iso = clamp(12.5*N*N/(L*t),u_ae.times[0].x,u_ae.times[0].y); }
    }
    auto_exp_state[0]=t;
    auto_exp_state[1]=N;
    auto_exp_state[2]=L;
    auto_exp_state[3]=iso;
    // Choose the smallest stack reaching S/N 40 at the metered key.
    // ISO changes the displayed level, never the photon budget.
    let duration=t*pow(base/N,2.);
    let source=max(1e-8,(L/1.08e-4-u_ae.cfg2.z)*u_ae.response.x*duration);
    let variance=source+u_ae.response.y*duration+u_ae.response.z;
    let required=ceil(1600.*variance/(source*source));
    auto_exp_state[4]=max(u_ae.timing.w,clamp(required,1.,u_ae.sky.w));
    return;
  }

  let min_mult = max(u_ae.cfg2.x, 0.02);
  let max_mult = max(u_ae.cfg2.y, min_mult);
  var next_target = clamp(1.0, min_mult, max_mult);
  var metered_lum = 0.24;

  if (active_w >= 16u) {
    let w_f = f32(active_w);
    let lo_t = w_f * clamp(u_ae.cfg0.z, 0.05, 0.90);
    let hi_t = w_f * clamp(u_ae.cfg0.w, clamp(u_ae.cfg0.z, 0.05, 0.90) + 0.05, 0.999);
    let span_log2 = AUTO_EXPOSURE_MAX_LOG2 - AUTO_EXPOSURE_MIN_LOG2;

    var cum = 0.0;
    var sum_log2 = 0.0;
    var sum_w = 0.0;
    var p_hi_log2 = AUTO_EXPOSURE_MIN_LOG2;

    for (var b: u32 = 1u; b < AUTO_EXPOSURE_HIST_BINS; b = b + 1u) {
      let c = f32(sh_counts[b]);
      if (c <= 0.0) {
        continue;
      }
      let prev = cum;
      cum = cum + c;
      let t_bin = (f32(b) - 0.5) / f32(AUTO_EXPOSURE_HIST_BINS - 1u);
      let b_log2 = AUTO_EXPOSURE_MIN_LOG2 + t_bin * span_log2;
      if (prev < hi_t && cum >= hi_t) {
        p_hi_log2 = b_log2;
      }
      let seg_lo = max(prev, lo_t);
      let seg_hi = min(cum, hi_t);
      if (seg_hi > seg_lo) {
        let dw = seg_hi - seg_lo;
        sum_log2 = sum_log2 + dw * b_log2;
        sum_w = sum_w + dw;
      }
    }

    let mean_log2 = select(-3.0, sum_log2 / sum_w, sum_w > 0.0);
    metered_lum = exp2(0.72 * mean_log2 + 0.28 * (p_hi_log2 - 1.8));
    let base_gain = u_ae.cfg2.w;
    let raw_mult = max(u_ae.cfg1.w, 0.02) / max(metered_lum * base_gain, 1e-6);
    next_target = clamp(raw_mult, min_mult, max_mult);
  }

  let was_init = auto_exp_state[3] > 0.5 && u_ae.cfg3.w < 0.5;
  var cur_mult = select(next_target, max(auto_exp_state[0], 1e-4), was_init);
  var tgt_mult = select(next_target, max(auto_exp_state[1], 1e-4), was_init);

  if (!was_init) {
    auto_exp_state[0] = next_target;
    auto_exp_state[1] = next_target;
    auto_exp_state[2] = metered_lum;
    auto_exp_state[3] = 1.0;
    return;
  }

  // 0.8% log deadband eliminates micro-flicker from single stars crossing screen borders
  if (abs(log(next_target / tgt_mult)) > 0.008) {
    tgt_mult = next_target;
  }

  let dt = clamp(u_ae.cfg1.x, 0.0, 0.5);
  // Asymmetric adaptation: faster stopping-down into bright cores, smooth eye dark-adaptation into space
  let tau = select(max(u_ae.cfg1.y, 0.05), max(u_ae.cfg1.z, 0.05), tgt_mult > cur_mult);
  let alpha = 1.0 - exp(-dt / tau);
  let new_mult = clamp(exp(log(cur_mult) + (log(tgt_mult) - log(cur_mult)) * alpha), min_mult, max_mult);

  auto_exp_state[0] = new_mult;
  auto_exp_state[1] = tgt_mult;
  auto_exp_state[2] = metered_lum;
  auto_exp_state[3] = 1.0;
}

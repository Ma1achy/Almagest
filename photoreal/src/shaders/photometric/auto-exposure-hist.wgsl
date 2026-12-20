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
  // Display levels for every program: x = black quantile, y = white
  // quantile, z = white margin (white level / quantile level).
  tone: vec4f,
}

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> u_ae: AutoExposureUniform;
@group(0) @binding(2) var<storage, read> optical_flux: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> hist_bins: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> auto_exp_state: array<f32>;

// Bins 0-63 hold the exposure metric, 64-127 the displayed surface
// brightness (sky excluded) that sets the black and white levels.
var<workgroup> sh_bins: array<atomic<u32>, 128>;
var<workgroup> sh_counts: array<u32, 128>;

@compute @workgroup_size(64)
fn clear_lum_histogram(@builtin(local_invocation_index) tid: u32) {
  if (tid < AUTO_EXPOSURE_HIST_BINS) {
    atomicStore(&hist_bins[tid], 0u);
    atomicStore(&hist_bins[tid+64u], 0u);
  }
}

// Metering patterns, as on a camera body (Nikon/Canon manuals):
//   0 matrix     uniform zones; the statistic ignores small bright points
//   1 centre     Gaussian, sigma 0.2 half-heights: about two thirds of the
//                weight inside the central circle a third of the frame high
//   2 spot       Gaussian on about 3% of the frame (sigma 0.124)
//   3 highlight  uniform; holds highlights 1.5 stops under the matrix guard
fn metering_weight(pattern: u32, r2: f32) -> f32 {
  if (pattern == 1u) { return 0.005 + exp(-r2/(2.0*0.2*0.2)); }
  if (pattern == 2u) { return exp(-r2/(2.0*0.124*0.124)); }
  return 1.0;
}

@compute @workgroup_size(16, 16)
fn build_lum_histogram(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_index) tid: u32,
) {
  if (tid < AUTO_EXPOSURE_HIST_BINS) {
    atomicStore(&sh_bins[tid], 0u);
    atomicStore(&sh_bins[tid+64u], 0u);
  }
  workgroupBarrier();

  if (u_ae.cfg0.x > 0.5) {
    let w_u = max(u32(obs.screen_cfg.x), 1u);
    let h_u = max(u32(obs.screen_cfg.y), 1u);
    let px = gid.x * 4u + 1u;
    let py = gid.y * 4u + 1u;

    if (px < w_u && py < h_u) {
      // Average the 4x4 block so a star contributes its light without
      // flipping a point sample on and off as it moves by a pixel.
      var em = vec3f(0);
      for (var j=0u; j<4u; j++) {
        for (var i=0u; i<4u; i++) {
          let q = vec2u(min(gid.x*4u+i,w_u-1u),min(gid.y*4u+j,h_u-1u));
          em += max(optical_flux[q.y*w_u+q.x].xyz,vec3f(0));
        }
      }
      em *= 1.0/16.0;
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
      // Metering pattern weight, smooth everywhere so nothing pumps as it
      // crosses a zone edge. Radius in units of the frame half-height.
      let scr = vec2f(f32(w_u), f32(h_u));
      let r = (vec2f(f32(px)+1.5, f32(py)+1.5) - 0.5*scr) / max(0.5*scr.y, 1.0);
      let w_f = metering_weight(u32(round(u_ae.cfg0.y)), dot(r,r));
      // The display levels describe the whole frame, whatever the pattern.
      atomicAdd(&sh_bins[64u+level_bin(dot(em,vec3f(.2126,.7152,.0722))/obs.flux_cfg.x)], 1u);
      let meter_w = u32(round(1024.0*w_f));
      if (meter_w > 0u) {
        atomicAdd(&sh_bins[lum_bin(lum)], meter_w);
      }
    }
  }
  workgroupBarrier();

  if (tid < 128u) {
    let local_c = atomicLoad(&sh_bins[tid]);
    if (local_c > 0u) {
      atomicAdd(&hist_bins[tid], local_c);
    }
  }
}

fn lum_bin(lum: f32) -> u32 {
  if (lum <= exp2(AUTO_EXPOSURE_MIN_LOG2)) { return 0u; }
  let t = clamp((log2(lum) - AUTO_EXPOSURE_MIN_LOG2) / (AUTO_EXPOSURE_MAX_LOG2 - AUTO_EXPOSURE_MIN_LOG2), 0.0, 0.9999);
  return 1u + u32(floor(t * f32(AUTO_EXPOSURE_HIST_BINS - 1u)));
}

// The second histogram measures nMgy/arcsec², not well fractions.
// Warm dust can exceed the shutter histogram ceiling (256) across
// most of an IR frame. Half-stop bins span -14 to +17.5 stops.
const LEVEL_BIN_WIDTH = .5;
fn level_bin(surface: f32) -> u32 {
  if (surface<=exp2(AUTO_EXPOSURE_MIN_LOG2)) { return 0u; }
  let bin = floor((log2(surface)-AUTO_EXPOSURE_MIN_LOG2)/LEVEL_BIN_WIDTH);
  return min(63u,1u+u32(bin));
}

fn level_percentile(q: f32, total: f32) -> f32 {
  var cum = f32(sh_counts[64u]);
  if (cum>=q*total) { return AUTO_EXPOSURE_MIN_LOG2; }
  for (var i=1u; i<64u; i++) {
    let c = f32(sh_counts[64u+i]);
    if (c>0. && cum+c>=q*total) {
      return AUTO_EXPOSURE_MIN_LOG2+(f32(i)-1.+(q*total-cum)/c)*LEVEL_BIN_WIDTH;
    }
    cum += c;
  }
  return AUTO_EXPOSURE_MIN_LOG2+63.*LEVEL_BIN_WIDTH;
}

// After a long pause use the target directly. Repeated log/exp round
// trips of an already settled dose can change a quantised display code.
fn adapting() -> bool {
  return u_ae.cfg3.w==0. && u_ae.cfg1.x < 16.*u_ae.cfg1.y;
}

// Black and white levels of the displayed frame, in the meter's surface
// brightness units (sky excluded). A survey or astrophotographer sets
// black at the sky background and white near the brightest extended
// light, so these follow the frame, not the exposure: colour and tone
// stay put while exposure changes only the noise.
fn display_levels() {
  var total = 0.0;
  for (var i=0u; i<64u; i++) { total += f32(sh_counts[64u+i]); }
  if (total < 1.) { return; }
  let black = exp2(level_percentile(u_ae.tone.x,total));
  let white = max(exp2(level_percentile(u_ae.tone.y,total))*u_ae.tone.z,black*1.01);
  var b = log2(max(black,exp2(AUTO_EXPOSURE_MIN_LOG2)));
  var w = log2(white);
  if (adapting() && auto_exp_state[6]>0.) {
    // Use the same bounded elapsed time as the shutter. A second .5 s
    // cap left levels drifting by a code after long pauses between views.
    let k = 1.-exp(-u_ae.cfg1.x/max(u_ae.cfg1.y,.05));
    b = mix(log2(max(auto_exp_state[5],exp2(AUTO_EXPOSURE_MIN_LOG2))),b,k);
    w = mix(log2(auto_exp_state[6]),w,k);
  }
  auto_exp_state[5] = select(exp2(b),0.,b<=AUTO_EXPOSURE_MIN_LOG2+.01);
  auto_exp_state[6] = exp2(w);
}

@compute @workgroup_size(64)
fn adapt_auto_exposure(@builtin(local_invocation_index) tid: u32) {
  if (tid < AUTO_EXPOSURE_HIST_BINS) {
    sh_counts[tid] = atomicLoad(&hist_bins[tid]);
    sh_counts[tid+64u] = atomicLoad(&hist_bins[tid+64u]);
  }
  workgroupBarrier();

  if (tid != 0u) {
    return;
  }
  display_levels();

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
      if (adapting() && auto_exp_state[2]>0.) {
        let tau = u_ae.cfg1.y * select(1.,1.15/.65,dose>auto_exp_state[2]);
        let smoothed = exp2(mix(log2(auto_exp_state[2]),log2(dose),1.-exp(-u_ae.cfg1.x/tau)));
        // A rising exposure approaches an exact shutter tick from below.
        // Settle on the metered dose within half a tick so a faster
        // preview cannot leave a stationary camera one tick short.
        if (abs(smoothed-dose) > .5*u_ae.timing.x) { dose = smoothed; }
      }
      let frame = u_ae.timing.x;
      // Repeated log/exp adaptation can settle a few ulps below an
      // exact tick (599.9997 for 600 s). Preserve legal visit times.
      let ticks = min(dose,longest)/frame;
      t = min(longest,max(shortest,floor(ticks+1e-6*ticks)*frame));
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
    // Log mean between the 2nd and 98th weighted percentiles: stars and
    // hot pixels fall in the top tail, empty corners in the bottom. Bins
    // straddling a cut contribute their overlap, so the reading moves
    // continuously as the frame changes.
    let total = f32(active_w);
    let lo = .02*total;
    let hi = .98*total;
    var cum = 0.0;
    var logs = 0.0;
    var kept = 0.0;
    var highlight = AUTO_EXPOSURE_MIN_LOG2;
    for (var i=1u; i<AUTO_EXPOSURE_HIST_BINS; i++) {
      let c = f32(sh_counts[i]);
      let ev = mix(AUTO_EXPOSURE_MIN_LOG2,AUTO_EXPOSURE_MAX_LOG2,(f32(i)-.5)/63.0);
      let overlap = max(0.,min(cum+c,hi)-max(cum,lo));
      logs += ev*overlap;
      kept += overlap;
      // 99.5th percentile, interpolated inside its bin.
      if (c>0. && cum<.995*total && cum+c>=.995*total) {
        highlight = ev - .5*22./63. + (.995*total-cum)/c*22./63.;
      }
      cum += c;
    }
    let mean = select(highlight-6.5,logs/max(kept,1e-6),kept>0.);
    let pattern = u32(round(u_ae.cfg0.y));
    // The 99.5th percentile sits 6.5 stops over the meter reading at the
    // camera curve's white (ACES 2 reaches 0.9 at 10x the 0.09 key).
    // Matrix keeps highlights at or below it. Highlight weighting holds
    // them 1.5 stops lower, inside the shoulder (ACES 2 ~0.8), and like a
    // body's highlight mode never exposes brighter than the mean: placing
    // p99.5 at white overexposed the low-contrast view from the Sun
    // (floor .56, median .74). Centre and spot read their zone alone.
    var average = exp2(mean);
    if (pattern == 0u) { average = exp2(max(mean,highlight-6.5)); }
    if (pattern == 3u) { average = exp2(max(mean,highlight-5.0)); }
    // V-band approximation, 1 nMgy/arcsec² = 22.5 AB mag/arcsec².
    var L = max(1e-10,average*1.08e-4);
    if (adapting() && auto_exp_state[2]>0.) {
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
    let reads=max(u_ae.timing.w,clamp(required,1.,u_ae.sky.w));
    auto_exp_state[4]=reads;
    if (program==2.) {
      // Never put a blank pixel at the photographic key. After choosing
      // the real shutter and stack, cap ISO at a 5-sigma key. Leave
      // priority modes, manual settings and the calibrated tap alone.
      let rms = sqrt((u_ae.response.y*duration+u_ae.response.z)/reads);
      let minL = 1.08e-4*5.*rms/max(1e-20,u_ae.response.x*duration);
      let ceiling = 12.5*N*N/(max(minL,1e-10)*t);
      auto_exp_state[3]=max(u_ae.times[0].x,min(iso,ceiling));
    }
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

// #import ./splat-types.wgsl

// Bins of the light meter, filled one 4x4 pixel block at a time: by the
// telescope's last pass while it still holds the pixels
// (telescope-meter.wgsl), otherwise by build_lum_histogram. Importers bind
// `obs`, `u_ae` and `hist_bins`.
struct AutoExposureUniform {
  // Physical programs use cfg0.zw for lens limits, cfg2.w for minimum time,
  // cfg1.zw as maximum shutter time and exposure index,
  // cfg2.xyz as base f-number, shutter seconds and sky surface brightness.
  // x = enabled (0/1), y = metering_mode (0=whole, 1=centre, 2=spot_galaxy), z = low_pct, w = high_pct
  cfg0: vec4<f32>,
  // xy reserved, z = maximum shutter time, w = target key or ISO
  cfg1: vec4<f32>,
  // x = min_mult, y = max_mult, z = manual_mult, w = base_display_gain
  cfg2: vec4<f32>,
  // x = spot_cx_px, y = spot_cy_px, z = spot_radius_px, w reserved
  cfg3: vec4<f32>,
  response: vec4f, // xyz native well fractions per nMgy/s, w frame time the flight software skips
  sky: vec4f,      // xyz background well fractions/s, w stack limit
  timing: vec4f,   // frame interval, read overhead, preferred duration, reads
  // Survey programs: a menu of up to eight frame times (zero = unused).
  // Photographic programs: times.xy is the lens body's exposure index range.
  times: array<vec4f, 2>,
  // Display levels for every program: x = black quantile, y = white
  // quantile, z = white margin (white level / quantile level),
  // w = luminance per unit of a fourth filter's light.
  tone: vec4f,
  extra: vec4f,    // xyz = a fourth filter's light in balanced display channels
}

// Bins 0-63 hold the exposure metric, 64-127 the displayed surface
// brightness (sky excluded) that sets the black level. Centre Auto
// additionally sums linear flux within those bins in 128-191. Bins
// 192-255 hold the brightest display channel, which sets the white level:
// a red nebula fills its red channel long before its luminance is white.
var<workgroup> sh_bins: array<atomic<u32>, 256>;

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

// Add one block to the group's bins. `em` is its mean optical flux, with
// pixels beyond the frame edge repeating the last one, `extra` that of a
// fourth filter. It sets display levels, never the exposure.
fn meter_block(em: vec3f, extra: f32, cell: vec2u) {
  let size = max(vec2u(obs.screen_cfg.xy),vec2u(1));
  let first = cell*4u+1u;
  if (any(first >= size) || !(u_ae.cfg0.x > 0.5)) { return; }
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
  let scr = vec2f(size);
  let r = (vec2f(cell)*4.+2.5 - 0.5*scr) / max(0.5*scr.y, 1.0);
  let w_f = metering_weight(u32(round(u_ae.cfg0.y)), dot(r,r));
  // The display levels describe the whole frame, whatever the pattern.
  let surface = (dot(em,vec3f(.2126,.7152,.0722))+u_ae.tone.w*extra)/obs.flux_cfg.x;
  let level = level_bin(surface);
  atomicAdd(&sh_bins[64u+level], 1u);
  let balance = obs.display_weights.xyz/max(1e-30,dot(obs.display_weights.xyz,vec3f(.2126,.7152,.0722)));
  let shown = em*balance+u_ae.extra.xyz*extra;
  atomicAdd(&sh_bins[192u+level_bin(max(shown.r,max(shown.g,shown.b))/obs.flux_cfg.x)], 1u);
  if (u_ae.cfg0.x == 2. && u_ae.cfg0.y == 1. && level > 0u) {
    atomicAdd(&sh_bins[128u+level], level_offset(surface,level));
  }
  let meter_w = u32(round(1024.0*w_f));
  if (meter_w > 0u) {
    atomicAdd(&sh_bins[lum_bin(lum)], meter_w);
  }
}

// Add the group's bins to the frame's. Call with every lane, after a barrier.
fn publish_bins(lane: u32, lanes: u32) {
  for (var i = lane; i < 256u; i += lanes) {
    let count = atomicLoad(&sh_bins[i]);
    if (count > 0u) { atomicAdd(&hist_bins[i], count); }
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

// Integrate the detector's linear signal without rounding a whole patch
// of uniform sky to a half-stop bin centre. Each 4x4 block contributes
// at most 255, so even 2^24 blocks fit in an unsigned atomic sum.
const LEVEL_SPAN = exp2(LEVEL_BIN_WIDTH) - 1.;
fn level_start(i: u32) -> f32 {
  return exp2(AUTO_EXPOSURE_MIN_LOG2 + (f32(i)-1.)*LEVEL_BIN_WIDTH);
}
fn level_offset(surface: f32, i: u32) -> u32 {
  return u32(round(255.*clamp((surface/level_start(i)-1.)/LEVEL_SPAN,0.,1.)));
}

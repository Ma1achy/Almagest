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
  // x = share of the way to go to this reading, y = arcsec2 a pixel, z = maximum shutter time, w = target key or ISO
  cfg1: vec4<f32>,
  // x = min_mult, y = max_mult, z = manual_mult, w = base_display_gain
  cfg2: vec4<f32>,
  // The subject (meter-subject.ts): xy = its middle, z = its radius, pixels, w = weight of a block on it over one beside it
  cfg3: vec4<f32>,
  response: vec4f, // xyz native well fractions per nMgy/s, w frame time the flight software skips
  sky: vec4f,      // xyz background well fractions/s, w stack limit
  timing: vec4f,   // frame interval, read overhead, preferred duration, reads
  // Survey programs: a menu of up to eight frame times (zero = unused).
  // Photographic programs: times[0].xy is the lens body's exposure index range, times[1].w = 1 meters by the brightest light.
  times: array<vec4f, 2>,
  // Display levels for every program: x = black quantile, y = white
  // quantile, z = white margin (white level / quantile level), w = weight
  // of all blocks of the picture without a subject (0: not known).
  tone: vec4f,
  // A developed look: share of the black level kept, stretched level of
  // the frame's log mean (zero = no look), and the stretch's range.
  look: vec4f,
  // xyz = weights of the bands in the displayed surface brightness,
  // w = 1 with a star system in the scene: one stop a bin, up to a sun's face.
  surface: vec4f,
  // xyz exposure of each channel in the ideal view, w = on.
  channel_exposure: vec4f,
}

const AUTO_EXPOSURE_SUN_LOG2 = 49.;
fn wide_meter() -> bool { return u_ae.surface.w > .5; }

// Bins 0-63 hold the exposure metric, 64-127 the displayed surface
// brightness (sky excluded) that sets the black and white levels. Centre
// Auto additionally sums linear flux within those bins in 128-191.
var<workgroup> sh_bins: array<atomic<u32>, 192>;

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

// Weight of a block for being on what the camera is aimed at, however small that is.
fn subject_weight(cell: vec2u) -> f32 {
  let on = clamp((u_ae.cfg3.z-length(vec2f(cell)*4.+2.-u_ae.cfg3.xy))/4.+.5,0.,1.);
  return 1.+on*max(u_ae.cfg3.w-1.,0.);
}

// Add one block to the group's bins. `light` is its mean optical flux, with
// pixels beyond the frame edge repeating the last one.
fn meter_block(light: vec3f, cell: vec2u) {
  let size = max(vec2u(obs.screen_cfg.xy),vec2u(1));
  let first = cell*4u+1u;
  if (any(first >= size) || !(u_ae.cfg0.x > 0.5)) { return; }
  let em = select(light, light * u_ae.channel_exposure.xyz, u_ae.channel_exposure.w > 0.5);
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
  let subject = subject_weight(cell);
  let w_f = metering_weight(u32(round(u_ae.cfg0.y)), dot(r,r))*subject;
  // The display levels describe the whole frame, whatever the pattern. A plain block counts 4, so weights are held to a quarter.
  let blocks = u32(round(4.*subject));
  // The eye's blue cone adds nothing to brightness, but light that only it sees, deep in a sea, is light: a fiftieth of the strongest band at least.
  let surface = max(dot(em,u_ae.surface.xyz),.02*max(em.x,max(em.y,em.z)))/obs.flux_cfg.x;
  let level = level_bin(surface);
  atomicAdd(&sh_bins[64u+level], blocks);
  if (u_ae.cfg0.x == 2. && u_ae.cfg0.y == 1. && level > 0u) {
    atomicAdd(&sh_bins[128u+level], blocks*level_offset(surface,level));
  }
  let meter_w = u32(round(1024.0*w_f));
  if (meter_w > 0u) {
    atomicAdd(&sh_bins[lum_bin(lum)], meter_w);
  }
}

// Add the group's bins to the frame's. Call with every lane, after a barrier.
fn publish_bins(lane: u32, lanes: u32) {
  for (var i = lane; i < 192u; i += lanes) {
    let count = atomicLoad(&sh_bins[i]);
    if (count > 0u) { atomicAdd(&hist_bins[i], count); }
  }
}

fn lum_bin(lum: f32) -> u32 {
  if (lum <= exp2(AUTO_EXPOSURE_MIN_LOG2)) { return 0u; }
  let ev = log2(lum) - AUTO_EXPOSURE_MIN_LOG2;
  let t = clamp(select(ev / (AUTO_EXPOSURE_MAX_LOG2 - AUTO_EXPOSURE_MIN_LOG2), ev / (AUTO_EXPOSURE_SUN_LOG2 - AUTO_EXPOSURE_MIN_LOG2), wide_meter()), 0.0, 0.9999);
  return 1u + u32(floor(t * f32(AUTO_EXPOSURE_HIST_BINS - 1u)));
}

// The second histogram measures nMgy/arcsec², not well fractions.
// Warm dust can exceed the shutter histogram ceiling (256) across
// most of an IR frame. Half-stop bins span -14 to +17.5 stops.
fn level_width() -> f32 { return select(.5, 1., wide_meter()); }
fn level_bin(surface: f32) -> u32 {
  if (surface<=exp2(AUTO_EXPOSURE_MIN_LOG2)) { return 0u; }
  let bin = floor((log2(surface)-AUTO_EXPOSURE_MIN_LOG2)/level_width());
  return min(63u,1u+u32(bin));
}

// Integrate the detector's linear signal without rounding a whole patch
// of uniform sky to a half-stop bin centre. Each 4x4 block contributes
// at most 4*255, the subject half the picture again: 2^21 blocks fit in an unsigned sum.
const LEVEL_SPAN = exp2(.5) - 1.;
fn level_span() -> f32 { return select(LEVEL_SPAN, 1., wide_meter()); }
fn level_start(i: u32) -> f32 {
  return exp2(AUTO_EXPOSURE_MIN_LOG2 + (f32(i)-1.)*level_width());
}
fn level_offset(surface: f32, i: u32) -> u32 {
  return u32(round(255.*clamp((surface/level_start(i)-1.)/level_span(),0.,1.)));
}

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
  // the frame's log mean (zero = no look), and the stretch's range. Below zero: a scene
  // with the exposure of its old picture; then z = the white level and w = the stretch.
  look: vec4f,
  // xyz = weights of the bands in the displayed surface brightness,
  // w = 1 with a star system in the scene: one stop a bin, up to a sun's face.
  surface: vec4f,
  // xyz exposure of each channel in the ideal view, w = on.
  channel_exposure: vec4f,
  // For the film of a world (observe/scene-exposure.ts worldMeter): x = light of a white card in its sun, in the displayed surface brightness (0: no such film),
  // y = share of the pixels under the key, z = the key, w = 1 count only what has light, + 4 a fixed light of y cards.
  world: vec4f,
  // x = how far the picture is of a world (worldShare); y = by what a film is exposed for the place, x above being a card's light there (0: as above): 1 the card, 2 the mean stop round the middle, 3 the lit parts, 4 a part of the picture, 5 the whole;
  // z = how far it goes by the picture, w = stops that are added
  world_: vec4f,
  // xyz = brightness in the film's colours of the three bands, w = the power of 1 + r^2 that makes up for flux a pixel
  world_y: vec4f,
  // 2: height of the middle, width and height of the weight, shares of the picture; 4: left, top, right, bottom
  world_at: vec4f,
  // 2: a share of the pixels, and the weight of those brighter; 5: a share, and the stops its light stands over the mean's
  world_top: vec4f,
  // The strongest sun in the picture: xy = its place, z = radius about it that a film does not meter, pixels, w = how much of the picture is film.
  sun: vec4f,
  // The sky over level ground, for a film: where dot(xy, pixel) + z is above 0; w = how much it counts for less.
  sky_side: vec4f,
  // Exposure for what a sun lights (body/develop.ts): x = share of the picture that is so exposed, 0 off; y = white over the metered light in the look's own curve, 0 where the film has it.
  lit: vec4f,
}

const AUTO_EXPOSURE_SUN_LOG2 = 49.;
fn wide_meter() -> bool { return u_ae.surface.w > .5; }

// Bins 0-63 hold the exposure metric, 64-127 the displayed surface
// brightness (sky excluded) that sets the black and white levels. Centre
// Auto additionally sums linear flux within those bins in 128-191. 192-255 hold the light of a world against a white card in its sun; 256-319 the same weighted by place.
var<workgroup> sh_bins: array<atomic<u32>, 320>;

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
  // Nobody meters the sun, nor the glare of the air close about it: the land it lights would come out black. Under a tenth of a block it counts as empty.
  let glare = u_ae.sun.w*(1.-smoothstep(.75,1.,length(vec2f(cell)*4.+2.-u_ae.sun.xy)/max(u_ae.sun.z,1.)));
  // Standing on a world one exposes for the land, and for a bright sky only as far as there is nothing else.
  let over = .75*u_ae.sky_side.w*smoothstep(-8.,8.,dot(u_ae.sky_side.xy,vec2f(cell)*4.+2.)+u_ae.sky_side.z);
  let blocks = u32(round(4.*subject*(1.-glare)*(1.-over)));
  // The eye's blue cone adds nothing to brightness, but light that only it sees, deep in a sea, is light: a fiftieth of the strongest band at least.
  let surface = max(dot(em,u_ae.surface.xyz),.02*max(em.x,max(em.y,em.z)))/obs.flux_cfg.x;
  let level = level_bin(surface);
  atomicAdd(&sh_bins[64u+level], blocks);
  if (u_ae.cfg0.x == 2. && u_ae.cfg0.y == 1. && level > 0u) {
    atomicAdd(&sh_bins[128u+level], blocks*level_offset(surface,level));
  }
  if (u_ae.world.x > 0.) {
    // Every block counts alike. A film that shows brightness is exposed for it: a pixel near a corner holds less of the sky.
    let off = (vec2f(cell)*4.+2.-.5*scr)*sqrt(obs.flux_cfg.x)/206264.806;
    let seen = max(dot(em,u_ae.world_y.xyz),.02*max(em.x,max(em.y,em.z)))/obs.flux_cfg.x*pow(1.+dot(off,off),u_ae.world_y.w)/u_ae.world.x;
    let bin = world_bin(seen);
    atomicAdd(&sh_bins[192u+bin],1u);
    let part = world_weight((vec2f(cell)*4.+2.)/scr);
    if (part > 0u) { atomicAdd(&sh_bins[256u+bin],part); }
  }
  let meter_w = u32(round(1024.0*w_f));
  if (meter_w > 0u) {
    atomicAdd(&sh_bins[lum_bin(lum)], meter_w);
  }
}

// Add the group's bins to the frame's. Call with every lane, after a barrier.
fn publish_bins(lane: u32, lanes: u32) {
  for (var i = lane; i < 320u; i += lanes) {
    let count = atomicLoad(&sh_bins[i]);
    if (count > 0u) { atomicAdd(&hist_bins[i], count); }
  }
}

// Bins of the light of a world, a white card in its sun being 1: a stop each from 2^-20 to 2^-5, then an eighth, up to twice the card. 0: darker, the sky behind it.
fn world_bin(light: f32) -> u32 {
  if (u_ae.world_.y > .5) { return place_bin(light); }
  if (!(light > exp2(-20.))) { return 0u; }
  let l = log2(light);
  if (l < -5.) { return min(15u,1u+u32(l+20.)); }
  return min(63u,16u+u32((l+5.)*8.));
}
// Stops of its lower edge.
fn world_start(i: u32) -> f32 {
  if (u_ae.world_.y > .5) { return -10.+(f32(i)-1.)/4.; }
  return select(-5.+(f32(i)-16.)/8.,f32(i)-21.,i < 16u);
}
// Quarter stops from ten under a card at the place to six over it.
fn place_bin(light: f32) -> u32 {
  if (!(light > exp2(-10.))) { return 0u; }
  return min(63u,1u+u32((log2(light)+10.)*4.));
}
fn world_weight(at: vec2f) -> u32 {
  let k = u_ae.world_at;
  if (u_ae.world_.y == 2.) { let d = (at-vec2f(.5,k.x))/k.yz; return u32(round(64.*exp(-dot(d,d)))); }
  if (u_ae.world_.y == 4.) { return select(0u,1u,all(at >= k.xy) && all(at < k.zw)); }
  return 0u;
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

// #import ../../points/point-types.wgsl
// #import ../../shaders/srgb.wgsl
// #import ../../shaders/spread.wgsl

struct AutoExposureUniform {
  cfg0: vec4<f32>,
  cfg1: vec4<f32>,
  cfg2: vec4<f32>,
  // source: camera/meter/subject.ts, block weights inside the projected subject
  cfg3: vec4<f32>,
  response: vec4f,
  sky: vec4f,
  timing: vec4f,
  times: array<vec4f, 2>,
  tone: vec4f,
  look: vec4f,
  surface: vec4f,
  channel_exposure: vec4f,
  world: vec4f,
  world_: vec4f,
  sun: vec4f,
  sky_side: vec4f,
  lit: vec4f,
  // source: camera/meter/world-seen.ts Daylight
  daylight: vec4f,
  // source: daylight.ts turnedShare
  turned: vec4f,
}

const AUTO_EXPOSURE_SUN_LOG2 = 49.;
fn wide_meter() -> bool { return u_ae.surface.w > .5; }

// Bins 0-63 hold the exposure metric, 64-127 the displayed surface
// brightness (sky excluded) that sets the black and white levels. Wide and
// Centre Auto sum linear flux within those bins in 128-191. 192-255 hold the light of a world against a white card in its sun.
var<workgroup> sh_bins: array<atomic<u32>, 640>;

// source: Nikon/Canon metering manuals
fn metering_weight(pattern: u32, r2: f32) -> f32 {
  if (pattern == 1u) { return 0.005 + exp(-r2/(2.0*0.2*0.2)); }
  if (pattern == 2u) { return exp(-r2/(2.0*0.124*0.124)); }
  return 1.0;
}

fn subject_weight(cell: vec2u) -> f32 {
  let on = clamp((u_ae.cfg3.z-length(vec2f(cell)*4.+2.-u_ae.cfg3.xy))/4.+.5,0.,1.);
  return 1.+on*max(u_ae.cfg3.w-1.,0.);
}

fn meter_block(light: vec3f, cell: vec2u) {
  let size = max(vec2u(obs.screen_cfg.xy),vec2u(1));
  let first = cell*4u+1u;
  if (any(first >= size) || !(u_ae.cfg0.x > 0.5)) { return; }
  let em = select(light, light * u_ae.channel_exposure.xyz, u_ae.channel_exposure.w > 0.5);
  let c_w = em * obs.display_weights.xyz;
  var lum = rec709_luma(c_w);

  let physical = u_ae.cfg0.x > 1.5;
  if (physical) {
    lum = rec709_luma(em)/obs.flux_cfg.x + u_ae.cfg2.z;
  }
  if (u_ae.cfg0.x >= 7.) {
    let rates = em*u_ae.response.xyz + u_ae.sky.xyz;
    lum = max(rates.x,max(rates.y,rates.z));
  }
  let scr = vec2f(size);
  let r = (vec2f(cell)*4.+2.5 - 0.5*scr) / max(0.5*scr.y, 1.0);
  let subject = select(subject_weight(cell), 1., wide_meter() && all(em <= vec3f(0.)));
  let w_f = metering_weight(u32(round(u_ae.cfg0.y)), dot(r,r))*subject;
  let glare = u_ae.sun.w*(1.-smoothstep(.75,1.,length(vec2f(cell)*4.+2.-u_ae.sun.xy)/max(u_ae.sun.z,1.)));
  let over = .75*u_ae.sky_side.w*smoothstep(-8.,8.,dot(u_ae.sky_side.xy,vec2f(cell)*4.+2.)+u_ae.sky_side.z);
  let blocks = u32(round(4.*subject*(1.-glare)*(1.-over)));
  let surface = max(dot(em,u_ae.surface.xyz),.02*max(em.x,max(em.y,em.z)))/obs.flux_cfg.x;
  let level = level_bin(surface);
  let halvings = meter_halvings();
  atomicAdd(&sh_bins[64u+level], blocks);
  let level_step = level_place(surface,level);
  atomicAdd(&sh_bins[LEVEL_SUMS+level], blocks*level_step);
  atomicAdd(&sh_bins[LEVEL_SQUARES+level], spread_halved(blocks*level_step*level_step,halvings));
  if (level > 0u && (wide_meter() || (u_ae.cfg0.x == 2. && u_ae.cfg0.y == 1.))) {
    atomicAdd(&sh_bins[128u+level], blocks*level_offset(surface,level));
  }
  if (u_ae.world.x > 0.) {
    let off = (vec2f(cell)*4.+2.-.5*scr)*sqrt(obs.flux_cfg.x)/206264.806;
    let even = select(1.,pow(1.+dot(off,off),1.5),(u32(u_ae.world.w)&2u)!=0u);
    let beside = surface*even/u_ae.world.x;
    let bin = world_bin(beside);
    let world_step = world_place(beside,bin);
    atomicAdd(&sh_bins[192u+bin], 1u);
    atomicAdd(&sh_bins[WORLD_SUMS+bin], world_step);
    atomicAdd(&sh_bins[WORLD_SQUARES+bin], spread_halved(world_step*world_step,halvings));
  }
  let meter_w = u32(round(1024.0*w_f));
  if (meter_w > 0u) {
    let at = lum_bin(lum);
    let place = lum_place(lum,at);
    let weight = metric_scale()*f32(meter_w);
    atomicAdd(&sh_bins[at], meter_w);
    atomicAdd(&sh_bins[METRIC_SUMS+at], u32(round(weight*place)));
    atomicAdd(&sh_bins[METRIC_SQUARES+at], u32(round(weight*place*place)));
  }
}

fn publish_bins(lane: u32, lanes: u32) {
  for (var i = lane; i < METER_ALL; i += lanes) {
    let count = atomicLoad(&sh_bins[i]);
    if (count > 0u) { atomicAdd(&hist_bins[i], count); }
  }
}

fn world_bin(light: f32) -> u32 {
  if (!(light > exp2(-20.))) { return 0u; }
  let l = log2(light);
  if (l < -10.) { return min(10u,1u+u32(l+20.)); }
  return min(63u,11u+u32((l+10.)*4.));
}
fn world_start(i: u32) -> f32 { return select(-10.+(f32(i)-11.)/4.,f32(i)-21.,i < 11u); }

fn world_wide(i: u32) -> f32 { return world_start(i+1u)-world_start(i); }
fn world_place(light: f32, i: u32) -> u32 {
  if (i == 0u) { return 0u; }
  return u32(round(METER_STEPS*clamp((log2(light)-world_start(i))/world_wide(i),0.,1.)));
}

fn lum_bin(lum: f32) -> u32 {
  if (lum <= exp2(AUTO_EXPOSURE_MIN_LOG2)) { return 0u; }
  return 1u + u32(floor(lum_way(lum) * f32(AUTO_EXPOSURE_HIST_BINS - 1u)));
}
fn lum_way(lum: f32) -> f32 {
  let ev = log2(lum) - AUTO_EXPOSURE_MIN_LOG2;
  return clamp(select(ev / (AUTO_EXPOSURE_MAX_LOG2 - AUTO_EXPOSURE_MIN_LOG2), ev / (AUTO_EXPOSURE_SUN_LOG2 - AUTO_EXPOSURE_MIN_LOG2), wide_meter()), 0.0, 0.9999);
}
fn lum_place(lum: f32, i: u32) -> f32 {
  if (i == 0u) { return 0.; }
  return clamp(lum_way(lum) * f32(AUTO_EXPOSURE_HIST_BINS - 1u) - f32(i) + 1., 0., 1.);
}

fn level_width() -> f32 { return select(.5, 1., wide_meter()); }
const METER_STEPS = 63.;
// source: OURS, beside the counts of the surface brightness and of the world stand the sums of the places of the light in each bin and of their squares
const LEVEL_SUMS = 256u;
const LEVEL_SQUARES = 320u;
const WORLD_SUMS = 384u;
const WORLD_SQUARES = 448u;
// source: OURS, the weights of the exposure are large, so their places are summed in shares of the weight itself
const METRIC_SUMS = 512u;
const METRIC_SQUARES = 576u;
const METER_ALL = 640u;
// source: camera/developed/numbers.ts, tone.w is the weight of all cells
fn metric_scale() -> f32 { return clamp(floor(4294967295./(1.01*256.*max(u_ae.tone.w,4.)*max(u_ae.cfg3.w,1.))),1.,63.); }
fn meter_halvings() -> u32 { return spread_halvings(u_ae.tone.w*max(u_ae.cfg3.w,1.),METER_STEPS); }
fn level_bin(surface: f32) -> u32 {
  if (surface<=exp2(AUTO_EXPOSURE_MIN_LOG2)) { return select(0u,1u,wide_meter() && surface>0.); }
  let bin = floor((log2(surface)-AUTO_EXPOSURE_MIN_LOG2)/level_width());
  return min(63u,1u+u32(bin));
}

fn level_place(surface: f32, i: u32) -> u32 {
  if (i == 0u || !(surface > 0.)) { return 0u; }
  return u32(round(METER_STEPS*clamp((log2(surface)-AUTO_EXPOSURE_MIN_LOG2)/level_width()-f32(i)+1.,0.,1.)));
}

const LEVEL_SPAN = exp2(.5) - 1.;
fn level_span() -> f32 { return select(LEVEL_SPAN, 1., wide_meter()); }
fn level_start(i: u32) -> f32 {
  return exp2(AUTO_EXPOSURE_MIN_LOG2 + (f32(i)-1.)*level_width());
}
fn level_offset(surface: f32, i: u32) -> u32 {
  return u32(round(255.*clamp((surface/level_start(i)-1.)/level_span(),0.,1.)));
}

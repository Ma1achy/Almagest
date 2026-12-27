// #import ../../points/splat-types.wgsl

struct AutoExposureUniform {
  cfg0: vec4<f32>,
  cfg1: vec4<f32>,
  cfg2: vec4<f32>,
  // The subject (meter-subject.ts): xy = its middle, z = its radius, pixels, w = weight of a block on it over one beside it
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
  // The strongest sun in the picture: xy = its place, z = radius about it that a film does not meter, pixels, w = how much of the picture is film.
  sun: vec4f,
  sky_side: vec4f,
  lit: vec4f,
}

const AUTO_EXPOSURE_SUN_LOG2 = 49.;
fn wide_meter() -> bool { return u_ae.surface.w > .5; }

// Bins 0-63 hold the exposure metric, 64-127 the displayed surface
// brightness (sky excluded) that sets the black and white levels. Wide and
// Centre Auto sum linear flux within those bins in 128-191. 192-255 hold the light of a world against a white card in its sun.
var<workgroup> sh_bins: array<atomic<u32>, 256>;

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
  var lum = dot(c_w, vec3f(0.212639006, 0.715168679, 0.072192315));

  let physical = u_ae.cfg0.x > 1.5;
  if (physical) {
    lum = dot(em,vec3f(.2126,.7152,.0722))/obs.flux_cfg.x + u_ae.cfg2.z;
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
  atomicAdd(&sh_bins[64u+level], blocks);
  if (level > 0u && (wide_meter() || (u_ae.cfg0.x == 2. && u_ae.cfg0.y == 1.))) {
    atomicAdd(&sh_bins[128u+level], blocks*level_offset(surface,level));
  }
  if (u_ae.world.x > 0.) {
    let off = (vec2f(cell)*4.+2.-.5*scr)*sqrt(obs.flux_cfg.x)/206264.806;
    let even = select(1.,pow(1.+dot(off,off),1.5),(u32(u_ae.world.w)&2u)!=0u);
    atomicAdd(&sh_bins[192u+world_bin(surface*even/u_ae.world.x)],1u);
  }
  let meter_w = u32(round(1024.0*w_f));
  if (meter_w > 0u) {
    atomicAdd(&sh_bins[lum_bin(lum)], meter_w);
  }
}

fn publish_bins(lane: u32, lanes: u32) {
  for (var i = lane; i < 256u; i += lanes) {
    let count = atomicLoad(&sh_bins[i]);
    if (count > 0u) { atomicAdd(&hist_bins[i], count); }
  }
}

fn world_bin(light: f32) -> u32 {
  if (!(light > exp2(-20.))) { return 0u; }
  let l = log2(light);
  if (l < -5.) { return min(15u,1u+u32(l+20.)); }
  return min(63u,16u+u32((l+5.)*8.));
}
fn world_start(i: u32) -> f32 { return select(-5.+(f32(i)-16.)/8.,f32(i)-21.,i < 16u); }

fn lum_bin(lum: f32) -> u32 {
  if (lum <= exp2(AUTO_EXPOSURE_MIN_LOG2)) { return 0u; }
  let ev = log2(lum) - AUTO_EXPOSURE_MIN_LOG2;
  let t = clamp(select(ev / (AUTO_EXPOSURE_MAX_LOG2 - AUTO_EXPOSURE_MIN_LOG2), ev / (AUTO_EXPOSURE_SUN_LOG2 - AUTO_EXPOSURE_MIN_LOG2), wide_meter()), 0.0, 0.9999);
  return 1u + u32(floor(t * f32(AUTO_EXPOSURE_HIST_BINS - 1u)));
}

fn level_width() -> f32 { return select(.5, 1., wide_meter()); }
fn level_bin(surface: f32) -> u32 {
  if (surface<=exp2(AUTO_EXPOSURE_MIN_LOG2)) { return select(0u,1u,wide_meter() && surface>0.); }
  let bin = floor((log2(surface)-AUTO_EXPOSURE_MIN_LOG2)/level_width());
  return min(63u,1u+u32(bin));
}

const LEVEL_SPAN = exp2(.5) - 1.;
fn level_span() -> f32 { return select(LEVEL_SPAN, 1., wide_meter()); }
fn level_start(i: u32) -> f32 {
  return exp2(AUTO_EXPOSURE_MIN_LOG2 + (f32(i)-1.)*level_width());
}
fn level_offset(surface: f32, i: u32) -> u32 {
  return u32(round(255.*clamp((surface/level_start(i)-1.)/level_span(),0.,1.)));
}
